"""
validation_pipeline.py
======================
Core engine for the AI Validation Audit feature.

Pipeline flow (user-initiated only — never auto-triggered):
  1. Resolve active validation_config + validation agent
  2. Discover active document types from document_templates
  3. For each type → resolve the single latest generated_artifact (done + indexed)
  4. Fetch document_nodes (heading, summary, feature_tags) for each artifact
  5. Serialize into a token-efficient node outline (NOT raw content)
  6. Invoke Validation LLM with assembled outlines
  7. Parse structured JSON report
  8. Persist one validation_results row per artifact type
  9. Log to Loki observability
"""

import json
import logging
import re
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException
from src.database.db import get_pool
from src.agents.utils import log_ai_interaction

logger = logging.getLogger("validation_pipeline")


# ─────────────────────────────────────────────────────────────────────────────
# STEP HELPERS
# ─────────────────────────────────────────────────────────────────────────────

async def _resolve_config(pool) -> Dict[str, Any]:
    """Fetch the single active validation_config. Raises 422 if none found."""
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            "SELECT * FROM validation_configs WHERE is_active = true ORDER BY updated_at DESC LIMIT 1"
        )
    if not row:
        raise HTTPException(status_code=422, detail="No active validation config configured. "
                            "Please activate one in the Validation Config page.")
    return dict(row)


async def _resolve_agent(pool) -> Dict[str, Any]:
    """Resolve the validation agent from system_settings. Raises 422 if not configured."""
    async with pool.acquire() as conn:
        setting = await conn.fetchrow(
            "SELECT value FROM system_settings WHERE key = 'active_validation_agent_id'"
        )
    agent_id = setting["value"] if setting and setting["value"] != "none" else None
    if not agent_id:
        raise HTTPException(status_code=422,
                            detail="Validation agent not configured. "
                            "Please assign one in the Generation Config page.")
    # Use get_record_by_id so the api_key is automatically decrypted before use
    from src.database.db import get_record_by_id
    agent_row = await get_record_by_id("ai_agents", agent_id)
    if not agent_row:
        raise HTTPException(status_code=422,
                            detail=f"Validation agent id={agent_id} not found in ai_agents table.")
    return agent_row


async def _discover_document_types(pool) -> List[str]:
    """Return list of active document type names from document_templates."""
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            "SELECT DISTINCT name FROM document_templates ORDER BY name"
        )
    types = [r["name"] for r in rows]
    if not types:
        raise HTTPException(status_code=422,
                            detail="No active document templates configured.")
    logger.info(f"[VALIDATION] Discovered {len(types)} active template type(s): {types}")
    return types


async def _resolve_latest_artifacts(pool, project_id: str, doc_types: List[str]) -> Dict[str, Dict[str, Any]]:
    """
    For each doc_type, find the single latest done+indexed generated_artifact,
    or if none exists, the latest uploaded document of that category/type.
    Returns dict: { artifact_type -> source_dict }
    Types with no matching artifact or document are silently skipped.
    """
    result: Dict[str, Dict[str, Any]] = {}
    async with pool.acquire() as conn:
        for doc_type in doc_types:
            # 1. Check generated_artifacts first
            row = await conn.fetchrow(
                """
                SELECT id, artifact_type, storage_path, created_at, 'generated' as source_kind
                FROM generated_artifacts
                WHERE project_id = $1::uuid
                  AND artifact_type ILIKE $2
                  AND status = 'done'
                  AND is_indexed = true
                ORDER BY created_at DESC
                LIMIT 1
                """,
                project_id, doc_type
            )
            if row:
                result[doc_type] = dict(row)
                logger.info(f"[VALIDATION]   {doc_type} → generated artifact id={row['id']} "
                            f"(created {row['created_at']})")
            else:
                # 2. Check uploaded documents
                doc_row = await conn.fetchrow(
                    """
                    SELECT id, category as artifact_type, storage_path, created_at, 'uploaded' as source_kind
                    FROM documents
                    WHERE project_id = $1::uuid
                      AND category ILIKE $2
                    ORDER BY created_at DESC
                    LIMIT 1
                    """,
                    project_id, doc_type
                )
                if doc_row:
                    result[doc_type] = dict(doc_row)
                    logger.info(f"[VALIDATION]   {doc_type} → uploaded document id={doc_row['id']} "
                                f"(uploaded {doc_row['created_at']})")
                else:
                    logger.info(f"[VALIDATION]   {doc_type} → no done+indexed artifact or uploaded document found, skipping.")

    if not result:
        raise HTTPException(status_code=422,
                            detail="No generated artifacts or uploaded source documents available for validation. "
                            "Please generate or upload at least one document first.")
    return result


async def _fetch_node_outline(pool, source_id: str, is_uploaded: bool = False) -> List[Dict[str, Any]]:
    """
    Fetch document_nodes for one artifact/document — heading, summary, feature_tags only.
    Ordered by ltree path so the outline preserves document structure.
    """
    filter_col = "document_id" if is_uploaded else "artifact_id"
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            f"""
            SELECT path::text, level, heading, summary, feature_tags
            FROM document_nodes
            WHERE {filter_col} = $1::uuid
            ORDER BY path ASC
            """,
            source_id
        )
    nodes = []
    for r in rows:
        tags = r["feature_tags"]
        if isinstance(tags, str):
            try:
                tags = json.loads(tags)
            except Exception:
                tags = []
        nodes.append({
            "path": r["path"],
            "level": r["level"] or 1,
            "heading": r["heading"] or "",
            "summary": r["summary"] or "",
            "feature_tags": tags if isinstance(tags, list) else [],
        })
    return nodes


def _serialize_node_outline(nodes: List[Dict[str, Any]], artifact_type: str, created_at: Any) -> str:
    """
    Format document_nodes as a structured outline string.
    Uses heading + summary + tags — never raw content — for token efficiency.
    """
    if not nodes:
        return f"=== {artifact_type} (generated {created_at}) ===\n[No nodes indexed for this artifact]\n"

    lines = [f"=== {artifact_type} (latest — generated {created_at}) ===", ""]
    for node in nodes:
        indent = "  " * max(0, node["level"] - 1)
        tags_str = (", ".join(node["feature_tags"])) if node["feature_tags"] else "—"
        lines.append(f"{indent}[{node['path']}] {node['heading']}")
        if node["summary"]:
            lines.append(f"{indent}    Summary : {node['summary']}")
        lines.append(f"{indent}    Tags    : {tags_str}")
        lines.append("")

    return "\n".join(lines)


# ─────────────────────────────────────────────────────────────────────────────
# LLM INVOCATION
# ─────────────────────────────────────────────────────────────────────────────

async def _invoke_validation_llm(
    agent: Dict[str, Any],
    config: Dict[str, Any],
    context: str,
    trace_id: str,
    project_id: str,
) -> Tuple[Optional[Dict[str, Any]], int, int, int]:
    """
    Call the Validation Agent LLM.
    Returns (parsed_report_dict, prompt_tokens, completion_tokens, latency_ms).
    On parse failure returns (None, ...) — caller handles gracefully.
    """
    import os
    import asyncio
    from langchain_openai import ChatOpenAI
    from langchain_core.messages import SystemMessage, HumanMessage
    from src.database.db import query_one

    # Fetch system prompt
    prompt_record = await query_one(
        "SELECT prompt FROM system_prompts WHERE purpose = 'validation_audit'"
    )
    system_prompt = prompt_record["prompt"] if prompt_record else (
        "You are a senior technical documentation auditor. "
        "Evaluate the provided document node outlines for cross-document consistency, "
        "completeness, quality, and gaps. Return ONLY valid JSON matching the schema provided."
    )

    # Append user's custom instructions from the config (if any)
    custom_instructions = (config.get("prompt") or "").strip()
    if custom_instructions:
        system_prompt = system_prompt + f"\n\nADDITIONAL INSTRUCTIONS FROM VALIDATION CONFIG:\n{custom_instructions}"

    json_schema_hint = (
        "\n\nRETURN ONLY a JSON object with this exact structure (no markdown fences):\n"
        "{\n"
        '  "overall_rating": <float 0-10>,\n'
        '  "overall_summary": "<2-3 sentence executive summary>",\n'
        '  "artifacts": {\n'
        '    "<ARTIFACT_TYPE>": {\n'
        '      "rating": <float 0-10>,\n'
        '      "is_consistent": <bool>,\n'
        '      "issues": [\n'
        '        {"severity": "<high|medium|low>", "section_path": "<dot.notation.path>",\n'
        '         "title": "<short title>", "description": "<what is wrong>", "suggestion": "<fix>"}\n'
        "      ],\n"
        '      "strengths": ["<string>"],\n'
        '      "gaps": ["<missing section or topic>"]\n'
        "    }\n"
        "  },\n"
        '  "cross_document_conflicts": [\n'
        '    {"severity": "<high|medium|low>", "documents": ["TYPE1","TYPE2"],\n'
        '     "description": "<conflict>", "affected_paths": ["path1","path2"]}\n'
        "  ]\n"
        "}"
    )

    user_message = (
        "Below are structured node outlines (heading + summary + tags) for each document. "
        "Evaluate them and return the validation report.\n\n"
        + context
        + json_schema_hint
    )

    llm = ChatOpenAI(
        model=agent["model"],
        openai_api_key=agent["api_key"],
        openai_api_base=os.getenv("OPENROUTER_BASE_URL"),
        temperature=0.1,
        max_retries=2,
        timeout=300,
    )

    start = time.time()
    try:
        response = await asyncio.wait_for(
            llm.ainvoke([
                SystemMessage(content=system_prompt),
                HumanMessage(content=user_message),
            ]),
            timeout=300,
        )
        latency_ms = int((time.time() - start) * 1000)

        usage = getattr(response, "usage_metadata", {}) or {}
        if not usage and hasattr(response, "response_metadata"):
            usage = response.response_metadata.get("token_usage", {})
        p_tokens = usage.get("input_tokens") or usage.get("prompt_tokens") or 0
        c_tokens = usage.get("output_tokens") or usage.get("completion_tokens") or 0

        raw_text = response.content or ""
        # Strip markdown fences if the model wraps output despite instructions
        cleaned = re.sub(r"^```(?:json)?\s*", "", raw_text.strip(), flags=re.IGNORECASE)
        cleaned = re.sub(r"\s*```$", "", cleaned.strip())

        # Extract JSON object
        match = re.search(r"\{.*\}", cleaned, re.DOTALL)
        if not match:
            raise ValueError("No JSON object found in LLM response.")
        report = json.loads(match.group())

        await log_ai_interaction(
            trace_id=trace_id,
            project_id=project_id,
            agent_name=agent["name"],
            model=agent["model"],
            purpose="validation_audit",
            input_text=user_message[:2000],
            output_text=raw_text[:2000],
            raw_response=response,
            prompt_tokens=p_tokens,
            completion_tokens=c_tokens,
            latency_ms=latency_ms,
            status="success",
        )
        logger.info(f"[VALIDATION] LLM call succeeded — "
                    f"p_tokens={p_tokens}, c_tokens={c_tokens}, latency={latency_ms}ms")
        return report, p_tokens, c_tokens, latency_ms

    except Exception as e:
        latency_ms = int((time.time() - start) * 1000)
        await log_ai_interaction(
            trace_id=trace_id,
            project_id=project_id,
            agent_name=agent.get("name", "Validation Agent"),
            model=agent.get("model", "unknown"),
            purpose="validation_audit",
            input_text=user_message[:2000],
            status="error",
            error_message=str(e),
            latency_ms=latency_ms,
        )
        logger.error(f"[VALIDATION] LLM call failed: {e}")
        raise


# ─────────────────────────────────────────────────────────────────────────────
# PERSIST RESULTS
# ─────────────────────────────────────────────────────────────────────────────

async def _persist_results(
    pool,
    project_id: str,
    config_id: str,
    agent_id: str,
    artifact_map: Dict[str, Dict[str, Any]],
    report: Dict[str, Any],
    threshold: float,
    run_at: str,
) -> List[Dict[str, Any]]:
    """
    Insert one validation_results row per artifact type.
    Returns list of saved result dicts.
    """
    saved = []
    artifacts_report = report.get("artifacts", {})
    overall_summary = report.get("overall_summary", "")

    async with pool.acquire() as conn:
        for doc_type, artifact_row in artifact_map.items():
            artifact_id = str(artifact_row["id"]) if artifact_row.get("source_kind") != "uploaded" else None
            art_data = artifacts_report.get(doc_type, {})

            score = art_data.get("rating")
            if score is not None:
                try:
                    score = float(score)
                except (TypeError, ValueError):
                    score = None

            is_consistent = art_data.get("is_consistent")
            if is_consistent is None and score is not None:
                is_consistent = score >= threshold

            # critique = per-artifact issue titles joined, or fall back to overall summary
            issues = art_data.get("issues", [])
            if issues:
                critique = "; ".join(i.get("title", "") for i in issues if i.get("title"))
            else:
                critique = overall_summary

            row = await conn.fetchrow(
                """
                INSERT INTO validation_results
                    (project_id, artifact_id, artifact_type, config_id, agent_id,
                     is_consistent, critique, score, report, created_at)
                VALUES
                    ($1::uuid, $2::uuid, $3, $4::uuid, $5::uuid,
                     $6, $7, $8, $9, $10::timestamptz)
                RETURNING *
                """,
                project_id,
                artifact_id,
                doc_type,
                config_id,
                agent_id,
                is_consistent if is_consistent is not None else False,
                critique,
                score,
                json.dumps(report),   # store full cross-doc report on each row
                run_at,
            )
            result = dict(row)
            # Parse report back to dict for API response
            if isinstance(result.get("report"), str):
                try:
                    result["report"] = json.loads(result["report"])
                except Exception:
                    pass
            saved.append(result)
            logger.info(f"[VALIDATION] Saved result: type={doc_type}, "
                        f"score={score}, is_consistent={is_consistent}")

    return saved


# ─────────────────────────────────────────────────────────────────────────────
# MAIN ENTRY POINT
# ─────────────────────────────────────────────────────────────────────────────

async def run_validation_audit(project_id: str) -> List[Dict[str, Any]]:
    """
    Full validation pipeline — called by ValidationService.run_project_audit().
    Returns list of saved validation_result dicts (one per artifact type validated).

    Never auto-triggered. Always called from:
      POST /api/validation/project/{project_id}/run
    """
    trace_id = str(uuid.uuid4())
    run_at = datetime.now(timezone.utc)

    logger.info("=" * 70)
    logger.info(f"[VALIDATION] START — project_id={project_id}, trace_id={trace_id}")
    logger.info("=" * 70)

    pool = await get_pool()

    # ── Step 1–2: Config + Agent ──────────────────────────────────────────────
    logger.info("[VALIDATION STEP 1] Resolving active validation config...")
    config = await _resolve_config(pool)
    logger.info(f"[VALIDATION STEP 1] Config: id={config['id']}, name={config.get('name')}")

    logger.info("[VALIDATION STEP 2] Resolving validation agent...")
    agent = await _resolve_agent(pool)
    logger.info(f"[VALIDATION STEP 2] Agent: id={agent['id']}, name={agent['name']}, model={agent['model']}")

    # ── Step 3: Discover document types ──────────────────────────────────────
    logger.info("[VALIDATION STEP 3] Discovering active document types from document_templates...")
    doc_types = await _discover_document_types(pool)

    # ── Step 4: Resolve latest artifact per type ──────────────────────────────
    logger.info(f"[VALIDATION STEP 4] Resolving latest artifact per type for project={project_id}...")
    artifact_map = await _resolve_latest_artifacts(pool, project_id, doc_types)
    logger.info(f"[VALIDATION STEP 4] Will validate {len(artifact_map)} artifact type(s): "
                f"{list(artifact_map.keys())}")

    # ── Step 5: Build node outlines ───────────────────────────────────────────
    logger.info("[VALIDATION STEP 5] Fetching document_nodes and building outlines...")
    outline_blocks: List[str] = []
    for doc_type, artifact_row in artifact_map.items():
        is_uploaded = artifact_row.get("source_kind") == "uploaded"
        nodes = await _fetch_node_outline(pool, str(artifact_row["id"]), is_uploaded=is_uploaded)
        logger.info(f"[VALIDATION STEP 5]   {doc_type}: {len(nodes)} node(s) fetched "
                    f"from source id={artifact_row['id']} (kind={artifact_row.get('source_kind')})")
        if not nodes:
            logger.warning(f"[VALIDATION STEP 5]   {doc_type} has 0 nodes — "
                           "artifact may not be fully indexed. Skipping this type.")
            continue
        outline = _serialize_node_outline(nodes, doc_type, artifact_row["created_at"])
        outline_blocks.append(outline)

    if not outline_blocks:
        raise HTTPException(status_code=422,
                            detail="No document nodes found for any artifact. "
                            "Please ensure artifacts are fully indexed before running validation.")

    full_context = "\n\n".join(outline_blocks)
    logger.info(f"[VALIDATION STEP 5] Total outline context length: {len(full_context)} chars")

    # ── Step 6: Fetch score threshold ─────────────────────────────────────────
    threshold = 6.0
    async with pool.acquire() as conn:
        t_row = await conn.fetchrow(
            "SELECT value FROM system_settings WHERE key = 'validation_score_threshold'"
        )
    if t_row:
        try:
            threshold = float(t_row["value"])
        except (TypeError, ValueError):
            pass
    logger.info(f"[VALIDATION STEP 6] Score threshold: {threshold}")

    # ── Step 7: Invoke Validation LLM ─────────────────────────────────────────
    logger.info("[VALIDATION STEP 7] Invoking Validation LLM...")
    report = None
    p_tokens = c_tokens = latency_ms = 0

    try:
        report, p_tokens, c_tokens, latency_ms = await _invoke_validation_llm(
            agent=agent,
            config=config,
            context=full_context,
            trace_id=trace_id,
            project_id=project_id,
        )
    except Exception as e:
        # Persist an error record for each artifact type so the UI can show "unavailable"
        logger.error(f"[VALIDATION STEP 7] LLM invocation failed: {e}")
        error_results = []
        async with pool.acquire() as conn:
            for doc_type, artifact_row in artifact_map.items():
                row = await conn.fetchrow(
                    """
                    INSERT INTO validation_results
                        (project_id, artifact_id, artifact_type, config_id, agent_id,
                         is_consistent, critique, score, report, created_at)
                    VALUES
                        ($1::uuid, $2::uuid, $3, $4::uuid, $5::uuid,
                         false, $6, NULL, NULL, NOW())
                    RETURNING *
                    """,
                    project_id,
                    str(artifact_row["id"]) if artifact_row.get("source_kind") != "uploaded" else None,
                    doc_type,
                    str(config["id"]),
                    str(agent["id"]),
                    f"Validation failed: {str(e)[:500]}",
                )
                error_results.append(dict(row))
        raise HTTPException(
            status_code=500,
            detail=f"Validation agent failed: {str(e)}. Error records saved — retry by clicking the button again."
        )

    # ── Step 8: Persist results ───────────────────────────────────────────────
    logger.info("[VALIDATION STEP 8] Persisting validation results...")
    saved = await _persist_results(
        pool=pool,
        project_id=project_id,
        config_id=str(config["id"]),
        agent_id=str(agent["id"]),
        artifact_map=artifact_map,
        report=report,
        threshold=threshold,
        run_at=run_at,
    )

    logger.info("=" * 70)
    logger.info(f"[VALIDATION] COMPLETE — project_id={project_id}, "
                f"artifacts_validated={len(saved)}, "
                f"overall_rating={report.get('overall_rating')}, "
                f"p_tokens={p_tokens}, c_tokens={c_tokens}, latency={latency_ms}ms")
    logger.info("=" * 70)

    return saved


# ─────────────────────────────────────────────────────────────────────────────
# VALIDATION CONTEXT FORMATTER (used by retrieve_context_node on regeneration)
# ─────────────────────────────────────────────────────────────────────────────

def format_validation_context(validation_report: Dict[str, Any], artifact_type: str) -> str:
    """
    Formats a stored validation_result.report into a correction directive block
    to be injected into retrieve_context_node during validation-aware regeneration.

    Called from: server/src/agents/nodes/retrieval.py (STEP 10 injection)
    """
    if not validation_report:
        return ""

    art_data = validation_report.get("artifacts", {}).get(artifact_type, {})
    overall_rating = validation_report.get("overall_rating", "N/A")
    overall_summary = validation_report.get("overall_summary", "")
    issues = art_data.get("issues", [])
    strengths = art_data.get("strengths", [])
    gaps = art_data.get("gaps", [])
    conflicts = validation_report.get("cross_document_conflicts", [])

    high_medium = [i for i in issues if i.get("severity") in ("high", "medium")]
    low_issues = [i for i in issues if i.get("severity") == "low"]

    lines = [
        "=== VALIDATION AUDIT REPORT — PREVIOUS VERSION ===",
        f"Overall Rating : {overall_rating}/10 — IMPROVEMENT REQUIRED",
        f"Summary        : {overall_summary}",
        "",
    ]

    if high_medium:
        lines.append("CRITICAL ISSUES TO FIX IN THIS REGENERATION:")
        lines.append("")
        for issue in high_medium:
            sev = issue.get("severity", "").upper()
            path = issue.get("section_path", "")
            title = issue.get("title", "")
            desc = issue.get("description", "")
            suggestion = issue.get("suggestion", "")
            lines.append(f"[{sev}] Section: {path}")
            lines.append(f"Issue : {title}")
            if desc:
                lines.append(f"Detail: {desc}")
            if suggestion:
                lines.append(f"→ FIX: {suggestion}")
            lines.append("")

    if low_issues:
        lines.append("MINOR IMPROVEMENTS (address if possible):")
        for issue in low_issues:
            lines.append(f"  [LOW] {issue.get('section_path','')} — {issue.get('title','')}: {issue.get('suggestion','')}")
        lines.append("")

    if gaps:
        lines.append("MISSING SECTIONS (must be added):")
        for gap in gaps:
            lines.append(f"  • {gap}")
        lines.append("")

    if conflicts:
        lines.append("CROSS-DOCUMENT CONFLICTS:")
        for c in conflicts:
            docs = " vs ".join(c.get("documents", []))
            sev = c.get("severity", "").upper()
            lines.append(f"  [{sev}] {docs} — {c.get('description', '')}")
        lines.append("")

    if strengths:
        lines.append("PREVIOUSLY STRONG SECTIONS (preserve these, do NOT reduce or remove):")
        for s in strengths:
            lines.append(f"  ✓ {s}")
        lines.append("")

    lines.append(
        "INSTRUCTION: Rewrite the full document addressing ALL issues listed above. "
        "Prioritise HIGH severity issues first. Do NOT remove or reduce sections listed as strengths."
    )
    lines.append("=== END VALIDATION CONTEXT ===")

    return "\n".join(lines)
