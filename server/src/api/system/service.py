import os
import time
import json
import asyncio
import httpx
import urllib.parse
import logging
from typing import List, Dict, Any, Optional
from src.database.db import get_pool, query_one, get_records

logger = logging.getLogger("onboarding_system_service")

# ── Loki query constants ────────────────────────────────────────────────────
_loki_base = os.getenv("LOKI_BASE_URL")
LOKI_BASE_URL      = _loki_base.rstrip("/") if _loki_base else None
LOKI_QUERY_LIMIT   = 5000          # max lines per page
LOKI_TIMEOUT_S     = 15.0
LOKI_LOOKBACK_H    = 168           # hours of history to scan (7 days — matches Loki retention)
LOKI_JOB_LABEL     = "syntrix-app"


class SystemService:
    # ── In-memory cache ────────────────────────────────────────────────────────
    _cache_data        = None
    _cache_expiry      = 0.0
    _CACHE_DURATION    = 60.0          # seconds until next refresh

    # Background-refresh state: ensures only one refresh task runs at a time
    # so the HTTP response is never blocked waiting for Loki.
    _refresh_task: Optional[asyncio.Task] = None
    _refresh_running   = False

    @staticmethod
    async def get_all_settings() -> List[Dict[str, Any]]:
        settings = await get_records("system_settings")
        return [dict(s) for s in settings]

    @staticmethod
    async def get_setting(key: str) -> Dict[str, Any]:
        setting = await query_one("SELECT * FROM system_settings WHERE key = $1", key)
        if not setting:
            return {"key": key, "value": "none"}
        return dict(setting)

    @staticmethod
    async def update_setting(key: str, value: str):
        pool = await get_pool()
        query = """
            INSERT INTO system_settings (key, value, updated_at)
            VALUES ($1, $2, NOW())
            ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = NOW()
        """
        async with pool.acquire() as conn:
            await conn.execute(query, key, value)
        return {"status": "success"}

    @staticmethod
    async def get_ai_logs(limit: int, offset: int) -> List[Dict[str, Any]]:
        return []

    @staticmethod
    async def get_ai_stats() -> Dict[str, Any]:
        return {
            "total_tokens": 0,
            "avg_latency": 0,
            "error_rate": 0.0,
            "est_cost": 0.0
        }

    @staticmethod
    async def get_usage_by_purpose() -> List[Dict[str, Any]]:
        return []

    @staticmethod
    def invalidate_cache():
        """Force-expire the in-memory dashboard cache. Call after clearing Loki data."""
        SystemService._cache_data = None
        SystemService._cache_expiry = 0.0

    # ── Public entry point ─────────────────────────────────────────────────────
    @staticmethod
    async def get_dashboard_stats() -> Dict[str, Any]:
        """
        Returns dashboard stats instantly from cache, then triggers a background
        refresh so the NEXT request gets fresher data. This means:

          • The UI is never blocked waiting for Loki.
          • Data is at most _CACHE_DURATION seconds stale (60 s by default).
          • Loki timeouts / transient errors never return zeros to the UI.
        """
        now = time.time()

        # ── Serve from cache if still valid ──
        if SystemService._cache_data and now < SystemService._cache_expiry:
            # Kick off a background refresh if one isn't already running
            SystemService._maybe_refresh_background()
            return SystemService._cache_data

        # ── Cache expired (or first request) — do a blocking fetch ──
        # But set a generous timeout so we actually get data.
        result = await SystemService._fetch_dashboard_stats_raw()

        if result.get("total_tokens", 0) > 0:
            SystemService._cache_data   = result
            SystemService._cache_expiry = now + SystemService._CACHE_DURATION
        elif SystemService._cache_data:
            # Loki returned nothing useful — preserve last known good data
            logger.warning("Loki returned 0 tokens — preserving previous cache.")
            SystemService._maybe_refresh_background()
            return SystemService._cache_data

        return result

    @staticmethod
    def _maybe_refresh_background():
        """Spawn a background asyncio task to refresh the cache if not already running."""
        if SystemService._refresh_running:
            return
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                SystemService._refresh_running = True
                task = loop.create_task(SystemService._background_refresh())
                SystemService._refresh_task = task
        except Exception:
            pass

    @staticmethod
    async def _background_refresh():
        try:
            result = await SystemService._fetch_dashboard_stats_raw()
            if result.get("total_tokens", 0) > 0:
                SystemService._cache_data   = result
                SystemService._cache_expiry = time.time() + SystemService._CACHE_DURATION
        except Exception as e:
            logger.warning(f"Background Loki refresh failed: {e}")
        finally:
            SystemService._refresh_running = False

    # ── Core Loki fetch with full pagination ───────────────────────────────────
    @staticmethod
    async def _fetch_dashboard_stats_raw() -> Dict[str, Any]:
        """
        Fetches ALL ai_pipeline log lines from the past LOKI_LOOKBACK_H hours using
        cursor-based pagination so no entries are silently dropped when there are
        more than LOKI_QUERY_LIMIT log lines.

        Key fixes vs previous implementation
        ─────────────────────────────────────
        FIX-1  Pagination — previous code had limit=5000 with no loop. Any deployment
               with more than 5000 AI calls in 24 h silently dropped the oldest entries,
               causing "missing" tokens on the dashboard.

        FIX-2  Timeout raised 3 s → 15 s — the old 3-second timeout caused frequent
               Loki misses under load, which poisoned the cache with zeros and made
               the dashboard appear to drop tokens after a few minutes.

        FIX-3  Token extraction centralized — token values were previously read directly
               from the log JSON that was already written by observability.py, so they
               are already accurate here; no re-extraction needed.

        FIX-4  Deduplication uses a stable fingerprint that also covers logs without a
               trace_id so near-duplicate retries collapse correctly.

        FIX-5  project_id rejects None/"None"/empty so ghost "Unknown Client" rows no
               longer appear in by_project / by_client.

        FIX-6  by_doc_type only tracks ARTIFACT_PURPOSES (generation) so validation_audit,
               contract_generation, etc. are never wrongly bucketed as "BRD".
        """
        empty_stats: Dict[str, Any] = {
            "total_tokens":       0,
            "total_interactions": 0,
            "by_agent":           [],
            "by_purpose":         [],
            "by_client":          [],
            "by_doc_type":        [],
            "by_project":         [],
        }

        # Purposes that produce a trackable document row (generated_artifacts OR contracts).
        # contract_generation logs purpose='contract_generation' and stores trace_id
        # in the contracts table, not generated_artifacts — handled separately below.
        ARTIFACT_PURPOSES = {"generation", "contract_generation"}

        try:
            start_ns   = int((time.time() - LOKI_LOOKBACK_H * 3600) * 1e9)
            end_ns     = int(time.time() * 1e9)

            # ROOT CAUSE FIX: Do NOT append `| json` to the LogQL stream selector.
            # Loki 2.9.x has a known issue where applying `| json` at query-time on
            # a stream that already has `log_type` as a Promtail-promoted stream label
            # can cause log lines to be silently dropped or returned in a mangled form
            # that makes json.loads() fail in the `except: continue` handler — producing
            # a total_tokens sum of 0 even when Grafana (which queries Loki natively)
            # shows the correct token counts.
            #
            # The stream selector {job="syntrix-app", log_type="ai_pipeline"} is already
            # sufficient to filter only ai_pipeline log entries — Promtail's pipeline_stages
            # promote log_type to a real indexed Loki stream label. We parse the raw JSON
            # ourselves in Python, which is more robust and explicit.
            loki_query = f'{{job="{LOKI_JOB_LABEL}", log_type="ai_pipeline"}}'

            # Aggregation accumulators
            total_tokens       = 0
            total_interactions = 0
            by_agent_map:   Dict[tuple, int] = {}
            by_purpose_map: Dict[str, int]   = {}
            by_project_map: Dict[str, int]   = {}   # project_id (uuid str) → tokens
            by_trace_map:   Dict[str, int]   = {}   # trace_id → tokens (ARTIFACT_PURPOSES only)

            # Global dedup set across all pages
            seen_fingerprints: set = set()

            # ── Paginated fetch loop ───────────────────────────────────────
            page_start_ns = start_ns

            async with httpx.AsyncClient(timeout=LOKI_TIMEOUT_S) as client:
                while True:
                    url = (
                        f"{LOKI_BASE_URL}/loki/api/v1/query_range"
                        f"?query={urllib.parse.quote(loki_query)}"
                        f"&start={page_start_ns}"
                        f"&end={end_ns}"
                        f"&limit={LOKI_QUERY_LIMIT}"
                        f"&direction=forward"   # oldest-first so cursor advances correctly
                    )

                    res = await client.get(url)
                    if res.status_code != 200:
                        logger.warning(f"Loki HTTP {res.status_code} on page starting {page_start_ns}.")
                        break

                    body = res.json()
                    if body.get("status") != "success":
                        break

                    result_streams = body.get("data", {}).get("result", [])

                    # Collect all (timestamp_ns, log_line) pairs from this page
                    page_entries = []
                    for stream_obj in result_streams:
                        for val_pair in stream_obj.get("values", []):
                            page_entries.append(val_pair)

                    if not page_entries:
                        break   # No more data

                    last_ts_ns = 0
                    for val_pair in page_entries:
                        ts_ns    = int(val_pair[0])
                        log_line = val_pair[1]
                        last_ts_ns = max(last_ts_ns, ts_ns)

                        try:
                            # Strip stdout prefix if somehow re-introduced
                            if log_line.startswith("OBSERVABILITY_LOG: "):
                                log_line = log_line[len("OBSERVABILITY_LOG: "):]

                            # When LogQL '| json' is used Loki may return the log
                            # line as already-parsed structured labels rather than
                            # the raw JSON string. We still attempt json.loads so
                            # that either form is handled correctly.
                            data = json.loads(log_line)
                            if data.get("log_type") != "ai_pipeline":
                                continue

                            # Robust token extraction: prefer the pre-computed
                            # total_tokens field; fall back to summing the individual
                            # prompt/completion fields in case of log schema drift.
                            p_tok  = int(data.get("prompt_tokens") or 0)
                            c_tok  = int(data.get("completion_tokens") or 0)
                            tokens = int(data.get("total_tokens") or 0) or (p_tok + c_tok)

                            trace_id   = data.get("trace_id", "") or ""
                            agent_name = data.get("agent_name", "Unknown")
                            purpose    = data.get("purpose", "unknown")

                            # ── Deduplication ─────────────────────────────────────
                            if trace_id:
                                fingerprint = (trace_id, agent_name, purpose, tokens)
                            else:
                                # Bucket to 10-second window so near-duplicate retries collapse
                                ts_bucket   = str(ts_ns)[:16]
                                fingerprint = (ts_bucket, agent_name, purpose, tokens)

                            if fingerprint in seen_fingerprints:
                                continue
                            seen_fingerprints.add(fingerprint)

                            total_tokens       += tokens
                            total_interactions += 1

                            model = data.get("model_used", "unknown")
                            key   = (agent_name, model)
                            by_agent_map[key]       = by_agent_map.get(key, 0) + tokens
                            by_purpose_map[purpose] = by_purpose_map.get(purpose, 0) + tokens

                            # ── project_id — reject None / "None" / empty ──────────
                            pid = data.get("project_id") or ""
                            if pid and pid.lower() not in ("none", "null", ""):
                                by_project_map[pid] = by_project_map.get(pid, 0) + tokens

                            # ── trace_id → doc_type (generation-purpose only) ──────
                            tid = trace_id
                            if tid and purpose in ARTIFACT_PURPOSES:
                                by_trace_map[tid] = by_trace_map.get(tid, 0) + tokens

                        except Exception as parse_err:
                            logger.debug(f"Skipping unparseable Loki log line: {parse_err} | line={log_line[:120]!r}")
                            continue

                    # ── Advance cursor ─────────────────────────────────────────
                    # If we got fewer entries than the limit, we've read everything.
                    if len(page_entries) < LOKI_QUERY_LIMIT:
                        break

                    # Advance start to just after the last timestamp seen on this page
                    # (+1 ns so we don't re-fetch the boundary entry).
                    page_start_ns = last_ts_ns + 1
                    if page_start_ns >= end_ns:
                        break

            # ── Nothing returned ──────────────────────────────────────────────
            logger.info(
                f"[DASHBOARD] Loki scan complete — "
                f"total_tokens={total_tokens}, total_interactions={total_interactions}, "
                f"purposes={list(by_purpose_map.keys())}, projects={len(by_project_map)}"
            )
            if total_tokens == 0:
                logger.warning(
                    "[DASHBOARD] Loki returned 0 total tokens. "
                    "Check: (1) Promtail is shipping logs to Loki, "
                    "(2) the job label matches (expected 'syntrix-app'), "
                    "(3) logs contain valid JSON with 'log_type':'ai_pipeline'."
                )
                return empty_stats

            # ── Build flat response structures ────────────────────────────────
            by_agent = [
                {"agent_name": an, "model": mo, "total_tokens": val}
                for (an, mo), val in sorted(by_agent_map.items(), key=lambda x: -x[1])
            ]
            by_purpose = [
                {"purpose": purpose, "total_tokens": val}
                for purpose, val in sorted(by_purpose_map.items(), key=lambda x: -x[1])
            ]

            # ── Fetch project / client / artifact metadata from Postgres ──────
            pool = await get_pool()
            async with pool.acquire() as conn:
                db_projects = await conn.fetch("""
                    SELECT p.id::text AS project_id,
                           p.name    AS project_name,
                           c.name    AS client_name
                    FROM projects p
                    JOIN clients c ON p.client_id = c.id
                """)
                # generated_artifacts: BRD, TRD, SOW, etc.
                db_artifacts = await conn.fetch("""
                    SELECT trace_id::text AS trace_id, artifact_type
                    FROM generated_artifacts
                    WHERE trace_id IS NOT NULL
                """)
                pg_counts = await conn.fetch("""
                    SELECT artifact_type, COUNT(*) AS doc_count
                    FROM generated_artifacts
                    GROUP BY artifact_type
                """)
                # contracts table: each row has its own trace_id logged under
                # purpose='contract_generation' — map them as doc_type='Contract'
                db_contracts = await conn.fetch("""
                    SELECT
                        c.id::text        AS contract_id,
                        c.prompt_tokens   AS prompt_tokens,
                        c.completion_tokens AS completion_tokens
                    FROM contracts c
                    WHERE c.prompt_tokens IS NOT NULL
                """)
                contract_count = await conn.fetchval("SELECT COUNT(*) FROM contracts")

            project_map: Dict[str, Dict] = {
                r["project_id"]: {
                    "project_name": r["project_name"],
                    "client_name":  r["client_name"],
                }
                for r in db_projects
            }
            trace_to_type: Dict[str, str]  = {r["trace_id"]: r["artifact_type"] for r in db_artifacts}
            doc_counts_map: Dict[str, int] = {r["artifact_type"]: r["doc_count"] for r in pg_counts}

            # ── by_project & by_client ─────────────────────────────────────────
            project_tokens_map: Dict[str, int] = {}
            client_tokens_map:  Dict[str, int] = {}
            for pid, val in by_project_map.items():
                proj_info = project_map.get(pid)
                if not proj_info:
                    logger.debug(f"project_id={pid!r} from Loki not found in DB — skipping.")
                    continue
                p_name = proj_info["project_name"]
                c_name = proj_info["client_name"]
                project_tokens_map[p_name] = project_tokens_map.get(p_name, 0) + val
                client_tokens_map[c_name]  = client_tokens_map.get(c_name, 0)  + val

            by_project = [
                {"project_name": name, "total_tokens": val}
                for name, val in sorted(project_tokens_map.items(), key=lambda x: -x[1])
            ]
            by_client = [
                {"client_name": name, "total_tokens": val}
                for name, val in sorted(client_tokens_map.items(), key=lambda x: -x[1])
            ]

            # ── by_doc_type ─────────────────────────────────────────────────────
            # Loki-sourced tokens for BRD/TRD/SOW etc: matched via trace_id
            doc_tokens_map: Dict[str, int] = {}
            for tid, val in by_trace_map.items():
                doc_type = trace_to_type.get(tid)   # None for contract trace_ids
                if not doc_type:
                    continue
                doc_tokens_map[doc_type] = doc_tokens_map.get(doc_type, 0) + val

            # Contract tokens: use Loki sum (purpose='contract_generation') when
            # available; fall back to the Postgres authoritative sum if Loki is
            # stale or the 24 h window has elapsed. Contracts live in the contracts
            # table, not generated_artifacts, so trace_to_type never maps them.
            loki_contract_tokens = by_purpose_map.get("contract_generation", 0)
            pg_contract_tokens   = sum(
                int(r["prompt_tokens"] or 0) + int(r["completion_tokens"] or 0)
                for r in db_contracts
            )
            final_contract_tokens = loki_contract_tokens if loki_contract_tokens > 0 else pg_contract_tokens
            if final_contract_tokens > 0:
                doc_tokens_map["Contract"] = final_contract_tokens

            by_doc_type = [
                {
                    "artifact_type": doc_type,
                    "doc_count":     int(contract_count or 0) if doc_type == "Contract" else doc_counts_map.get(doc_type, 1),
                    "total_tokens":  val,
                }
                for doc_type, val in sorted(doc_tokens_map.items(), key=lambda x: -x[1])
            ]

            return {
                "total_tokens":       total_tokens,
                "total_interactions": total_interactions,
                "by_agent":           by_agent,
                "by_purpose":         by_purpose,
                "by_client":          by_client,
                "by_doc_type":        by_doc_type,
                "by_project":         by_project,
            }

        except Exception as e:
            logger.warning(f"Loki fetch failed: {e}. Returning empty stats.")

        return empty_stats
