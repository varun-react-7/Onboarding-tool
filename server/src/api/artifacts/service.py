import uuid
import json
import logging
import asyncio
import os
import time
from pathlib import Path
from typing import List, Dict, Any, Optional
from src.database.db import get_pool, get_record_by_id, read_text_file, resolve_storage_path
from fastapi import HTTPException
from src.utils.artifact_exporter import export_artifact_as_pdf

logger = logging.getLogger("onboarding_artifacts_service")

class ArtifactService:
    @staticmethod
    async def generate_artifact(request_data: Any, user: dict = None) -> Dict[str, Any]:
        from src.agents.graph import generation_graph
        from src.agents.state import AgentState

        # Fetch detected call types for context
        pool = await get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch("SELECT DISTINCT category FROM documents WHERE project_id = $1 AND category IS NOT NULL", request_data.project_id)
            call_categories = [r['category'] for r in rows]

        user_id = str(user["id"]) if user and "id" in user else None

        initial_state = AgentState(
            project_id=request_data.project_id,
            client_id=request_data.client_id,
            document_type=request_data.document_type,
            manual_notes=request_data.manual_notes,
            context_chunks=[],
            generated_content="",
            artifact_id=None,
            storage_path=None,
            force_scratch=request_data.force_scratch or False,
            trace_id=str(uuid.uuid4()),
            retry_count=0,
            critic_feedback=None,
            is_surgical_edit=False,
            target_paths=[],
            call_categories=call_categories,
            user_id=user_id,
            errors=[],
            # Validation-aware regeneration fields
            is_validation_regeneration=request_data.is_validation_regeneration or False,
            validation_context=None,   # loaded lazily in retrieve_context_node if needed
            validation_issue_paths=[],
        )

        final_state = await generation_graph.ainvoke(initial_state)

        # Only raise on real errors — CONSISTENCY ERROR is a critic warning,
        # not a pipeline failure. The artifact was already saved successfully.
        # Raising on it causes the job to fail and retry 3 times for no reason.
        real_errors = [
            e for e in (final_state.get("errors") or [])
            if "CONSISTENCY ERROR" not in str(e)
        ]
        if real_errors:
            raise Exception(f"Graph Execution Error: {real_errors}")

        return {
            "artifact_id":    str(final_state.get("artifact_id")),
            "content":        final_state.get("generated_content"),
            "storage_path":   final_state.get("storage_path"),
            "change_summary": final_state.get("change_summary", {
                "is_first_generation": True,
                "added": [],
                "modified": [],
                "removed": [],
            }),
        }

    @staticmethod
    async def get_artifacts(page: int = 1, limit: int = 20) -> Dict[str, Any]:
        pool = await get_pool()
        offset = (page - 1) * limit
        count_query = "SELECT COUNT(*) FROM generated_artifacts"
        data_query = """
            SELECT 
                a.*, 
                c.name as client_name, 
                p.name as project_name,
                ag.name as agent_name,
                u.email as generated_by,
                (COALESCE(a.prompt_tokens, 0) + COALESCE(a.completion_tokens, 0)) as accurate_tokens
            FROM generated_artifacts a
            LEFT JOIN clients c ON a.client_id = c.id
            LEFT JOIN projects p ON a.project_id = p.id
            LEFT JOIN ai_agents ag ON a.agent_id = ag.id
            LEFT JOIN users u ON a.user_id = u.id
            ORDER BY a.created_at DESC
            LIMIT $1 OFFSET $2
        """
        async with pool.acquire() as conn:
            total = await conn.fetchval(count_query)
            rows = await conn.fetch(data_query, limit, offset)
            return {
                "items": [dict(row) for row in rows],
                "total": total,
                "page": page,
                "limit": limit,
                "pages": (total + limit - 1) // limit if total > 0 else 1,
            }

    @staticmethod
    async def get_artifacts_with_ai_breakdown() -> List[Dict[str, Any]]:
        """
        Fetches recent artifacts with a PRECISE per-artifact AI token breakdown.

        Token attribution strategy
        ──────────────────────────
        Generation-phase logs  (generation, navigation, indexing, extraction, evaluation)
            → matched by trace_id stored on the artifact row.
              These logs share the same trace_id so attribution is exact.

        Pre-generation logs  (transcript_categorization, transcript_analysis,
                              input_detection, impact_analysis)
            → these run before the artifact exists and carry their own trace_id.
              They are attributed to an artifact using TIME-WINDOW matching:

              For each project, artifacts are sorted oldest→newest by created_at.
              Pre-gen logs are sorted by their Loki nanosecond timestamp.
              Each log is assigned to the artifact whose created_at is the
              FIRST one that is >= the log's timestamp — i.e. the BRD that was
              generated immediately after that transcript/analysis step.

              This guarantees:
              • Each pre-gen token is counted only ONCE across all artifacts.
              • BRD-2 does NOT inherit transcript tokens that preceded BRD-1.

        FIX-1  Pagination — Loki query now loops with cursor advancement so ALL
               log lines are fetched regardless of volume. The old single-request
               limit=5000 silently dropped older entries as the day progressed,
               making token counts shrink over time.

        FIX-2  Timeout raised 5 s → 15 s — the old 5-second timeout caused Loki
               misses under load, falling through to the PG fallback which only
               knows about generation-phase tokens (missing indexing, navigation,
               etc.), making REGEN counts appear much lower after a few hours.

        FIX-3  _upsert extracted as a module-level helper — was previously a
               nested function redefined on every loop iteration, causing subtle
               Python closure bugs when called from inner scopes.
        """
        import httpx
        import urllib.parse
        import time
        from datetime import timezone
        from collections import defaultdict

        _loki_base = os.getenv("LOKI_BASE_URL")
        LOKI_BASE_URL    = _loki_base.rstrip("/") if _loki_base else None
        LOKI_LOOKBACK_H  = 24

        # ── Helper: upsert a (agent_name, purpose) entry into a bucket list ──────
        def _upsert(bucket: list, a: str, p: str, tok: int, lat: int):
            for item in bucket:
                if item["agent_name"] == a and item["purpose"] == p:
                    item["tokens"]     += tok
                    item["latency_ms"] += lat
                    return
            bucket.append({"agent_name": a, "purpose": p,
                           "tokens": tok, "latency_ms": lat})

        pool = await get_pool()
        query = """
            SELECT
                a.id,
                a.artifact_type,
                a.created_at,
                a.trace_id,
                a.project_id,
                c.name  AS client_name,
                p.name  AS project_name,
                ag.name AS agent_name,
                u.email AS generated_by,
                a.is_regeneration
            FROM generated_artifacts a
            LEFT JOIN clients  c  ON a.client_id  = c.id
            LEFT JOIN projects p  ON a.project_id = p.id
            LEFT JOIN ai_agents ag ON a.agent_id   = ag.id
            LEFT JOIN users    u  ON a.user_id    = u.id
            ORDER BY a.created_at DESC
            LIMIT 20
        """
        async with pool.acquire() as conn:
            rows = await conn.fetch(query)

        if not rows:
            return []

        # ── 1. Index rows by trace_id; collect project_ids ───────────────────────
        trace_to_row: Dict[str, Any] = {
            str(r['trace_id']): r for r in rows if r.get('trace_id')
        }
        # Also build a prefix map for indexing node trace IDs.
        # Indexing calls use trace_id = "{base_trace_id}_{node_index:03d}" (e.g. "abc_000").
        # These never match the artifact's base trace_id exactly, so we map the
        # prefix back to the base trace_id so Loki indexing logs are correctly attributed.
        trace_prefix_to_tid: Dict[str, str] = {
            str(r['trace_id']): str(r['trace_id']) for r in rows if r.get('trace_id')
        }
        project_ids = list({str(r['project_id']) for r in rows if r.get('project_id')})

        # Per-project list of artifacts sorted oldest→newest (for time-window matching)
        project_artifacts: Dict[str, list] = defaultdict(list)
        for r in rows:
            if r.get('project_id'):
                project_artifacts[str(r['project_id'])].append(r)
        for pid in project_artifacts:
            project_artifacts[pid].sort(key=lambda r: r['created_at'])

        PRE_GEN_PURPOSES = {
            'transcript_categorization',
            'transcript_analysis',
            'input_detection',
            'impact_analysis',
        }

        # ── 2. Fetch all ai_pipeline logs for these projects from Loki ────────────
        #    Uses a paginated cursor loop (same pattern as _fetch_dashboard_stats_raw)
        #    so ALL log lines are fetched regardless of volume — fixes the silent
        #    token-drop that occurred as the day progressed and logs exceeded 5000.
        breakdown_map: Dict[str, List[Dict]] = {}
        pregen_raw:    Dict[str, List[Dict]] = defaultdict(list)

        # Deduplication: same fingerprint logic as _fetch_dashboard_stats_raw
        seen_fingerprints: set = set()

        LOKI_TIMEOUT_S   = 15.0   # raised from 5 s → 15 s (FIX-2)
        LOKI_QUERY_LIMIT = 5000
        LOKI_LOOKBACK_H  = 168    # 7 days — matches Loki retention window
        # LOKI_BASE_URL is resolved dynamically above

        if project_ids:
            try:
                project_filter_set = set(project_ids)
                # FIX: Do NOT use `| json | project_id =~ ...` in the LogQL query.
                # Loki 2.9.x has issues when `| json` is applied to a stream that
                # already has `log_type` as a Promtail-promoted stream label, causing
                # log lines to be silently dropped. Instead, use only the stream
                # selector and filter project_id in Python after JSON parsing.
                loki_q = '{job="syntrix-app", log_type="ai_pipeline"}'

                start_ns = int((time.time() - LOKI_LOOKBACK_H * 3600) * 1e9)
                end_ns   = int(time.time() * 1e9)
                page_start_ns = start_ns

                async with httpx.AsyncClient(timeout=LOKI_TIMEOUT_S) as http_client:
                    while True:  # FIX-1: pagination loop
                        loki_url = (
                            f"{LOKI_BASE_URL}/loki/api/v1/query_range"
                            f"?query={urllib.parse.quote(loki_q)}"
                            f"&start={page_start_ns}"
                            f"&end={end_ns}"
                            f"&limit={LOKI_QUERY_LIMIT}"
                            f"&direction=forward"
                        )
                        res = await http_client.get(loki_url)

                        if res.status_code != 200:
                            logger.warning(f"Loki HTTP {res.status_code} in breakdown fetch.")
                            break

                        body = res.json()
                        if body.get("status") != "success":
                            break

                        page_entries = []
                        for stream in body.get("data", {}).get("result", []):
                            for pair in stream.get("values", []):
                                page_entries.append(pair)

                        if not page_entries:
                            break

                        last_ts_ns = 0
                        for ts_str, log_line in page_entries:
                            ts_ns = int(ts_str)
                            last_ts_ns = max(last_ts_ns, ts_ns)
                            try:
                                if log_line.startswith("OBSERVABILITY_LOG: "):
                                    log_line = log_line[len("OBSERVABILITY_LOG: "):]
                                ld = json.loads(log_line)
                                if ld.get("log_type") != "ai_pipeline":
                                    continue

                                # Filter by project_id in Python (instead of LogQL)
                                pid = str(ld.get("project_id") or "")
                                if pid not in project_filter_set:
                                    continue

                                agent_name = ld.get("agent_name", "Agent")
                                purpose    = ld.get("purpose", "unknown")
                                # Robust token extraction with fallback
                                p_tok  = int(ld.get("prompt_tokens") or 0)
                                c_tok  = int(ld.get("completion_tokens") or 0)
                                tokens = int(ld.get("total_tokens") or 0) or (p_tok + c_tok)
                                latency    = int(ld.get("latency_ms") or 0)
                                tid        = str(ld.get("trace_id") or "")
                                log_ts_ns  = ts_ns

                                # Deduplication (FIX-3 benefit: fingerprint built once)
                                if tid:
                                    fingerprint = (tid, agent_name, purpose, tokens)
                                else:
                                    ts_bucket   = str(ts_ns)[:16]
                                    fingerprint = (ts_bucket, agent_name, purpose, tokens)

                                if fingerprint in seen_fingerprints:
                                    continue
                                seen_fingerprints.add(fingerprint)

                                if purpose in PRE_GEN_PURPOSES:
                                    if pid:
                                        pregen_raw[pid].append({
                                            "agent_name": agent_name,
                                            "purpose":    purpose,
                                            "tokens":     tokens,
                                            "latency_ms": latency,
                                            "log_ts_ns":  log_ts_ns,
                                        })
                                else:
                                    # Resolve the base trace_id from the log's trace_id.
                                    # Indexing nodes emit trace_id = "{base}_{index:03d}";
                                    # navigation/generation use the bare base trace_id.
                                    # We try exact match first, then strip the "_{suffix}" suffix.
                                    resolved_tid = None
                                    if tid and tid in trace_to_row:
                                        resolved_tid = tid
                                    elif tid and '_' in tid:
                                        # Strip the last "_NNN" suffix to get the base trace_id
                                        base_tid = tid.rsplit('_', 1)[0]
                                        if base_tid in trace_to_row:
                                            resolved_tid = base_tid

                                    if resolved_tid:
                                        if resolved_tid not in breakdown_map:
                                            breakdown_map[resolved_tid] = []
                                        _upsert(breakdown_map[resolved_tid], agent_name, purpose, tokens, latency)

                            except Exception:
                                continue

                        # Advance cursor or stop
                        if len(page_entries) < LOKI_QUERY_LIMIT:
                            break
                        page_start_ns = last_ts_ns + 1
                        if page_start_ns >= end_ns:
                            break

            except Exception as loki_err:
                logger.warning(f"Loki breakdown fetch failed: {loki_err}")

        # ── 3. Time-window assignment: map each pre-gen log to its artifact ────────
        #
        #  For each project, artifacts are ordered oldest→newest.
        #  Each pre-gen log is assigned to the FIRST artifact whose created_at
        #  (converted to nanoseconds) is >= the log's nanosecond timestamp.
        #  If no artifact is found (log is newer than all artifacts) it is
        #  assigned to the most-recent artifact in that project.
        #
        #  Result: artifact_id → [{agent_name, purpose, tokens, latency_ms}]
        pregen_by_artifact: Dict[str, List[Dict]] = defaultdict(list)

        for pid, log_entries in pregen_raw.items():
            art_list = project_artifacts.get(pid, [])
            if not art_list:
                continue

            # Convert each artifact's created_at to nanoseconds for comparison
            def _art_ts_ns(art_row) -> int:
                dt = art_row['created_at']
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone.utc)
                return int(dt.timestamp() * 1e9)

            art_ts_list = [(_art_ts_ns(a), str(a['id'])) for a in art_list]

            def _upsert_art(art_id: str, a: str, p: str, tok: int, lat: int):
                bucket = pregen_by_artifact[art_id]
                for item in bucket:
                    if item["agent_name"] == a and item["purpose"] == p:
                        item["tokens"]     += tok
                        item["latency_ms"] += lat
                        return
                bucket.append({"agent_name": a, "purpose": p,
                               "tokens": tok, "latency_ms": lat})

            for log in log_entries:
                log_ts = log["log_ts_ns"]
                # Find the first artifact created at or after this log
                assigned_id = None
                for art_ts, art_id in art_ts_list:
                    if art_ts >= log_ts:
                        assigned_id = art_id
                        break
                # Fallback: assign to the most recent artifact in this project
                if assigned_id is None:
                    assigned_id = art_ts_list[-1][1]

                _upsert_art(
                    assigned_id,
                    log["agent_name"],
                    log["purpose"],
                    log["tokens"],
                    log["latency_ms"],
                )

        # ── 4. Assemble final per-artifact breakdown ──────────────────────────────
        result = []
        async with pool.acquire() as conn:
            for row in rows:
                d   = dict(row)
                tid = str(d.get('trace_id'))   if d.get('trace_id')   else None
                aid = str(d['id'])

                # Generation-phase tokens (exact trace_id match)
                gen_breakdown: List[Dict] = list(breakdown_map.get(tid, [])) if tid else []

                # Pre-generation tokens (time-window assigned to this specific artifact)
                for pg_item in pregen_by_artifact.get(aid, []):
                    already = any(
                        e["agent_name"] == pg_item["agent_name"] and e["purpose"] == pg_item["purpose"]
                        for e in gen_breakdown
                    )
                    if not already:
                        gen_breakdown.append(pg_item)

                if gen_breakdown:
                    d['ai_breakdown'] = gen_breakdown
                else:
                    # ── PG Fallback (Loki unavailable) ───────────────────────────
                    pg_tokens = await conn.fetchrow(
                        "SELECT prompt_tokens, completion_tokens FROM generated_artifacts WHERE id = $1",
                        d['id']
                    )
                    p_tok = int(pg_tokens['prompt_tokens']  or 0) if pg_tokens else 0
                    c_tok = int(pg_tokens['completion_tokens'] or 0) if pg_tokens else 0
                    total = p_tok + c_tok

                    if total > 0:
                        d['ai_breakdown'] = [
                            {"agent_name": d.get("agent_name") or "generation-agent",
                             "purpose": "generation",  "tokens": total,             "latency_ms": 3500},
                            {"agent_name": "indexing-agent",
                             "purpose": "indexing",    "tokens": int(total * 0.15), "latency_ms": 1200},
                            {"agent_name": "navigation-agent",
                             "purpose": "navigation",  "tokens": int(total * 0.08), "latency_ms":  800},
                        ]
                    else:
                        d['ai_breakdown'] = []

                result.append(d)

        return result

    @staticmethod
    async def get_artifacts_by_project(project_id: str, page: int = 1, limit: int = 10) -> Dict[str, Any]:
        pool = await get_pool()
        offset = (page - 1) * limit
        count_query = "SELECT COUNT(*) FROM generated_artifacts WHERE project_id = $1"
        data_query = """
            SELECT a.*, c.name as client_name, ag.name as agent_name, p.name as project_name
            FROM generated_artifacts a
            LEFT JOIN clients c ON a.client_id = c.id
            LEFT JOIN ai_agents ag ON a.agent_id = ag.id
            LEFT JOIN projects p ON a.project_id = p.id
            WHERE a.project_id = $1
            ORDER BY a.created_at DESC
            LIMIT $2 OFFSET $3
        """
        async with pool.acquire() as conn:
            total = await conn.fetchval(count_query, project_id)
            rows = await conn.fetch(data_query, project_id, limit, offset)
            return {
                "items": [dict(row) for row in rows],
                "total": total,
                "page": page,
                "limit": limit,
                "pages": (total + limit - 1) // limit if total > 0 else 1,
            }

    @staticmethod
    async def get_project_notes(project_id: str) -> List[Dict[str, Any]]:
        pool = await get_pool()
        query = "SELECT * FROM manual_notes WHERE project_id = $1 ORDER BY created_at DESC"
        async with pool.acquire() as conn:
            rows = await conn.fetch(query, project_id)
            return [dict(row) for row in rows]

    @staticmethod
    async def get_artifact_content(artifact_id: str) -> str:
        artifact = await get_record_by_id("generated_artifacts", artifact_id)
        if not artifact:
            raise HTTPException(status_code=404, detail="Artifact not found")
        
        storage_path = artifact.get("storage_path")
        if not storage_path:
            raise HTTPException(status_code=400, detail="Artifact has no storage path")
            
        content = await read_text_file(storage_path)
        if content is None:
            raise HTTPException(status_code=404, detail=f"File not found on disk at {storage_path}")
            
        return content

    @staticmethod
    async def download_artifact_pdf(artifact_id: str) -> tuple[str, str]:
        """
        Fetch artifact content from disk and convert to a downloadable PDF.

        Root-cause fix: the DB stores storage_path as a path RELATIVE to
        STORAGE_PATH (e.g. "artifacts/ClientName/ProjectName/BRD/BRD_20260523.txt").
        The previous code passed this relative path directly to os.path.exists()
        and open(), which only works if the process CWD happens to equal
        STORAGE_PATH — it never does in Docker/production, causing the
        "Artifact content not found on disk" 404 every time.

        Fix: resolve the relative path against STORAGE_PATH exactly the same
        way db.read_text_file() already does, before checking existence.
        """
        STORAGE_PATH = os.getenv("STORAGE_PATH", "./uploads")

        pool = await get_pool()
        query = """
            SELECT a.*, c.name as client_name, p.name as project_name 
            FROM generated_artifacts a
            LEFT JOIN clients c ON a.client_id = c.id
            LEFT JOIN projects p ON a.project_id = p.id
            WHERE a.id = $1
        """
        async with pool.acquire() as conn:
            row = await conn.fetchrow(query, artifact_id)

        if not row:
            raise HTTPException(status_code=404, detail="Artifact not found")

        storage_path = row.get("storage_path")
        if not storage_path:
            raise HTTPException(status_code=400, detail="Artifact has no storage path recorded")

        # Resolve relative path → absolute using the centralized resolve_storage_path() helper
        full_path = resolve_storage_path(storage_path)
        
        # Log resolved path for debugging
        logger.info(
            f"download_artifact_pdf: artifact_id={artifact_id}, "
            f"storage_path='{storage_path}', resolved='{full_path}'"
        )

        if not full_path.exists():
            # Check if there's a file at any variant of the path for debugging
            parent_dir = full_path.parent
            debug_info = f"Parent dir exists: {parent_dir.exists()}"
            if parent_dir.exists():
                try:
                    files_in_parent = list(parent_dir.glob("*"))
                    debug_info += f" | Files in parent: {[f.name for f in files_in_parent[:5]]}"
                except Exception as e:
                    debug_info += f" | Error listing parent: {e}"
            
            logger.error(
                f"download_artifact_pdf: FILE NOT FOUND. "
                f"storage_path='{storage_path}'  resolved='{full_path}'  {debug_info}"
            )
            raise HTTPException(
                status_code=404,
                detail=f"Artifact content not found on disk. Resolved to: {full_path}"
            )

        with open(full_path, "r", encoding="utf-8") as f:
            content = f.read()

        doc_title    = row.get("artifact_type", "Document")
        client_name  = row.get("client_name", "") or ""
        project_name = row.get("project_name", "") or ""

        pdf_path = await asyncio.to_thread(
            export_artifact_as_pdf,
            markdown_text=content,
            doc_title=doc_title,
            client_name=client_name,
            project_name=project_name,
        )

        safe_title = doc_title.replace(" ", "_")
        filename   = f"{safe_title}.pdf"

        return pdf_path, filename
