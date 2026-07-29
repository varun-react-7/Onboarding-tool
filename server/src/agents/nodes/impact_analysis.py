import os
import re
import json
import time
import uuid
import asyncio
import logging
from typing import Dict, Any, List, Optional

from src.database.db import get_pool, query_one
from src.agents.utils import get_agent_for_purpose, invoke_llm_with_retry, log_ai_interaction

logger = logging.getLogger("onboarding_impact_analysis")


# ─── RETRIEVAL (Pure PostgreSQL — Zero LLM) ─────────────────────────────────

async def _fetch_router_settings(pool) -> tuple:
    """Reuses the same router settings as retrieval.py (no duplication)."""
    threshold = 0.50
    limit = 10
    try:
        async with pool.acquire() as conn:
            t_row = await conn.fetchrow(
                "SELECT value FROM system_settings WHERE key = 'router_confidence_threshold'"
            )
            l_row = await conn.fetchrow(
                "SELECT value FROM system_settings WHERE key = 'router_max_local_nodes'"
            )
            if t_row:
                threshold = float(t_row['value'])
            if l_row:
                limit = int(l_row['value'])
    except Exception as e:
        logger.warning(f"[IMPACT] Failed to fetch router settings: {e}. Using defaults.")
    return threshold, limit


async def _retrieve_nodes_for_doc_type(
    pool, project_id: str, doc_type: str, query: str, limit: int
) -> List[Dict[str, Any]]:
    """
    BM25 Trigram Match + ltree Cohort Expansion — pure PostgreSQL, zero LLM.
    Filters by artifact_type via JOIN (no extra columns needed on document_nodes).
    """
    if not query or len(query.strip()) < 5:
        return []

    try:
        async with pool.acquire() as conn:
            # Step 1: BM25 Trigram Match
            local_results = await conn.fetch("""
                SELECT dn.path::text, dn.heading, dn.content,
                       GREATEST(similarity(dn.heading, $2), similarity(dn.content, $2)) AS score
                FROM document_nodes dn
                JOIN generated_artifacts ga ON dn.artifact_id = ga.id
                WHERE dn.project_id = $1::uuid
                  AND ga.artifact_type ILIKE $3
                ORDER BY score DESC LIMIT $4
            """, project_id, query[:500], doc_type, limit)

            if not local_results:
                return []

            logger.info(f"[IMPACT] BM25 returned {len(local_results)} nodes for '{doc_type}'")

            # Step 2: ltree Cohort Expansion (parents + siblings for context)
            matched_paths = [r['path'] for r in local_results]
            cohort = await conn.fetch("""
                SELECT DISTINCT ON (dn.path) dn.path::text, dn.heading, dn.content
                FROM document_nodes dn
                JOIN generated_artifacts ga ON dn.artifact_id = ga.id
                WHERE dn.project_id = $1::uuid
                  AND ga.artifact_type ILIKE $2
                  AND EXISTS (
                      SELECT 1 FROM unnest($3::ltree[]) p
                      WHERE dn.path @> p OR p @> dn.path
                  )
                LIMIT $4
            """, project_id, doc_type, matched_paths, limit)

            logger.info(f"[IMPACT] Cohort expanded to {len(cohort)} nodes for '{doc_type}'")
            return [dict(r) for r in cohort]

    except Exception as e:
        logger.error(f"[IMPACT] Retrieval error for doc_type='{doc_type}': {e}")
        return []


def _build_query_from_analysis(analysis_result: dict) -> str:
    """
    Builds a clean BM25 search query from transcript analysis output (unified format).
    Uses structured fields — never raw transcript text.
    """
    parts = []

    if analysis_result.get('what_you_did'):
        parts.append(str(analysis_result['what_you_did']))

    for field in ('key_requirements', 'next_steps', 'priority_items', 'needs_identified'):
        val = analysis_result.get(field)
        if isinstance(val, list):
            parts.append(' '.join(str(v) for v in val))
        elif isinstance(val, str) and val.strip():
            parts.append(val)

    for field in ('technical_scope', 'constraints', 'business_goals'):
        val = analysis_result.get(field)
        if isinstance(val, list):
            parts.append(' '.join(str(v) for v in val))

    # Fallback: use mistakes/pros/cons if no structured fields available
    if not parts:
        for field in ('mistakes', 'pros', 'cons', 'avoid_next_time'):
            val = analysis_result.get(field)
            if isinstance(val, list):
                parts.append(' '.join(str(v) for v in val))

    query = ' '.join(parts).strip()
    return query[:2000] if query else ""


# ─── AI COMPARISON (Receives pre-fetched data only) ─────────────────────────

async def _compare_with_llm(
    doc_type: str,
    nodes: List[Dict[str, Any]],
    new_content: str,
    agent: Dict[str, Any],
    trace_id: str = None,
    project_id: str = None
) -> Dict[str, Any]:
    """
    AI agent performs COMPARISON ONLY — does NOT fetch data.
    Receives pre-fetched nodes from PostgreSQL + new content.
    """
    from langchain_openai import ChatOpenAI
    from langchain_core.messages import HumanMessage

    # Build existing sections text from pre-fetched nodes
    sections_text = "\n\n".join([
        f"### {n['heading']}\n{n['content'][:500]}"
        for n in nodes
    ])

    # Fetch prompt from system_prompts table (frontend-editable)
    prompt_record = await query_one(
        "SELECT prompt FROM system_prompts WHERE purpose = 'impact_analysis'"
    )

    if prompt_record and prompt_record['prompt']:
        prompt = prompt_record['prompt'] \
            .replace("{document_type}", doc_type) \
            .replace("{new_content}", new_content[:5000]) \
            .replace("{existing_sections}", sections_text[:8000])
    else:
        # Hardcoded fallback (should never be needed if migration ran)
        prompt = (
            f"Compare this new input against the existing {doc_type} sections.\n\n"
            f"NEW INPUT:\n{new_content[:5000]}\n\n"
            f"EXISTING SECTIONS:\n{sections_text[:8000]}\n\n"
            f"Return JSON with affected_document, severity, summary, major_changes array."
        )

    llm = ChatOpenAI(
        model=agent['model'],
        api_key=agent['api_key'],
        base_url=os.getenv("OPENROUTER_BASE_URL"),
        temperature=0,
        max_retries=2,
        timeout=45
    )

    try:
        start_time = time.time()
        response = await invoke_llm_with_retry(
            llm, [HumanMessage(content=prompt)], max_attempts=3, initial_backoff=2.0
        )
        latency = int((time.time() - start_time) * 1000)

        # Extract JSON from response
        match = re.search(r'\{.*\}', response.content, re.DOTALL)
        if not match:
            raise ValueError("No JSON found in AI response")

        result = json.loads(match.group())

        # Ensure required fields
        result.setdefault("affected_document", doc_type)
        result.setdefault("severity", "low")
        result.setdefault("summary", "")
        result.setdefault("major_changes", [])
        result.setdefault("total_sections_analyzed", len(nodes))
        result.setdefault("unchanged_sections_count",
                          len(nodes) - len(result.get("major_changes", [])))

        # Log interaction for observability
        usage = getattr(response, 'usage_metadata', {})
        if not usage and hasattr(response, 'response_metadata'):
            usage = response.response_metadata.get('token_usage', {})

        await log_ai_interaction(
            trace_id=trace_id,
            project_id=project_id,
            agent_name=agent['name'],
            model=agent['model'],
            purpose='impact_analysis',
            input_text=prompt[:2000],
            output_text=response.content,
            raw_response=response,
            prompt_tokens=usage.get('input_tokens') or usage.get('prompt_tokens') or 0,
            completion_tokens=usage.get('output_tokens') or usage.get('completion_tokens') or 0,
            latency_ms=latency,
            status='success'
        )

        return result

    except Exception as e:
        logger.error(f"[IMPACT] LLM comparison failed for '{doc_type}': {e}")
        await log_ai_interaction(
            trace_id=trace_id,
            project_id=project_id,
            agent_name=agent.get('name', 'Impact Analysis'),
            model=agent.get('model', 'unknown'),
            purpose='impact_analysis',
            input_text=prompt[:2000],
            status='error',
            error_message=str(e)
        )
        return {
            "affected_document": doc_type,
            "severity": "unknown",
            "summary": f"Analysis failed: {str(e)}",
            "major_changes": [],
            "total_sections_analyzed": len(nodes),
            "unchanged_sections_count": len(nodes)
        }


# ─── MAIN ENTRY POINT ───────────────────────────────────────────────────────

async def analyze_regeneration_impact(
    project_id: str,
    client_id: str,
    new_content: str,
    trigger_type: str = "transcript",
    document_id: str = None,
    trace_id: str = None,
    selected_document_types: List[str] = None
) -> Dict[str, Any]:
    """
    DATA FLOW (strict separation):
    1. PostgreSQL: Query distinct document_types for this project
    2. PostgreSQL: For each doc type, run BM25/Cohort/Top-K retrieval (ZERO LLM)
    3. AI Agent:   Receives pre-fetched nodes + new_content → COMPARISON ONLY
    4. PostgreSQL: Store results in regeneration_impact_analysis table
    5. Return impact report to frontend
    """
    if not trace_id:
        trace_id = str(uuid.uuid4())

    logger.info("=" * 70)
    logger.info(f"[IMPACT] START — project_id={project_id}, trigger={trigger_type}, selected={selected_document_types}")
    logger.info("=" * 70)

    pool = await get_pool()

    # 1. Get existing document types for this project
    async with pool.acquire() as conn:
        doc_type_rows = await conn.fetch("""
            SELECT DISTINCT artifact_type FROM generated_artifacts
            WHERE project_id = $1::uuid AND is_indexed = true
        """, project_id)

    if not doc_type_rows:
        logger.info("[IMPACT] No existing indexed artifacts — skipping (first-time generation).")
        return {
            "analysis_id": None,
            "impact_results": [],
            "trace_id": trace_id,
            "message": "No existing documents to compare against."
        }

    doc_types = [r['artifact_type'] for r in doc_type_rows]
    if selected_document_types is not None:
        doc_types = [dt for dt in doc_types if any(dt.lower() == sdt.lower() for sdt in selected_document_types)]

    if not doc_types:
        logger.info("[IMPACT] No matching document types selected/found for comparison.")
        return {
            "analysis_id": None,
            "impact_results": [],
            "trace_id": trace_id,
            "message": "No matching document types selected for comparison."
        }

    logger.info(f"[IMPACT] Found {len(doc_types)} active doc type(s): {doc_types}")

    # 2. Get the impact analysis agent (from frontend config)
    try:
        agent = await get_agent_for_purpose("impact_analysis")
    except Exception as e:
        logger.error(f"[IMPACT] No impact analysis agent configured: {e}")
        return {
            "analysis_id": None,
            "impact_results": [],
            "trace_id": trace_id,
            "error": "Impact analysis agent not configured. Please assign one in Generation Config."
        }

    # 3. Fetch router settings
    _, local_limit = await _fetch_router_settings(pool)

    # 4. For each document type: retrieve nodes (PostgreSQL) then compare (AI)
    impact_results = []
    for doc_type in doc_types:
        logger.info(f"[IMPACT] Processing '{doc_type}'...")

        # Step A: PostgreSQL retrieval (zero LLM)
        nodes = await _retrieve_nodes_for_doc_type(
            pool, project_id, doc_type, new_content, local_limit
        )

        if not nodes:
            logger.info(f"[IMPACT] No matching nodes for '{doc_type}' — skipping.")
            continue

        # Step B: AI comparison (receives pre-fetched data only)
        impact = await _compare_with_llm(
            doc_type, nodes, new_content, agent,
            trace_id=trace_id, project_id=project_id
        )
        impact_results.append(impact)

    # 5. Store results in database
    analysis_id = None
    try:
        async with pool.acquire() as conn:
            row = await conn.fetchrow("""
                INSERT INTO regeneration_impact_analysis
                    (project_id, client_id, document_id, trigger_type,
                     trigger_content, impact_results, model_used,
                     trace_id, status)
                VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6::jsonb, $7, $8::uuid, 'completed')
                RETURNING id
            """, project_id, client_id,
                 document_id if document_id else None,
                 trigger_type,
                 new_content[:5000],
                 json.dumps(impact_results),
                 agent.get('model', 'unknown'),
                 trace_id)

            analysis_id = str(row['id']) if row else None
    except Exception as e:
        logger.error(f"[IMPACT] Failed to store results: {e}")

    logger.info("=" * 70)
    logger.info(f"[IMPACT] COMPLETE — {len(impact_results)} doc type(s) analyzed, "
                f"analysis_id={analysis_id}")
    logger.info("=" * 70)

    return {
        "analysis_id": analysis_id,
        "impact_results": impact_results,
        "trace_id": trace_id
    }


async def detect_input_type(content: str, project_id: str = None, trace_id: str = None) -> Dict[str, Any]:
    """
    Pass 0: Detects whether uploaded content is a transcript or requirement document.
    Uses the frontend-configured input_detection agent + prompt.
    """
    if not content or len(content.strip()) < 50:
        return {"input_type": "transcript", "confidence": 0.5}

    try:
        agent = await get_agent_for_purpose("input_detection")
    except Exception:
        # Fallback: simple heuristic if no agent configured
        logger.warning("[IMPACT] No input_detection agent configured — using heuristic.")
        return _heuristic_input_detection(content)

    from langchain_openai import ChatOpenAI
    from langchain_core.messages import HumanMessage

    # Fetch prompt from system_prompts (frontend-editable)
    prompt_record = await query_one(
        "SELECT prompt FROM system_prompts WHERE purpose = 'input_detection'"
    )
    prompt_template = prompt_record['prompt'] if prompt_record else (
        "Determine if this is a transcript or requirement document.\n"
        "CONTENT:\n{content}\n\n"
        'Return JSON: {"input_type": "transcript" or "requirement_document", "confidence": 0.9}'
    )
    prompt = prompt_template.replace("{content}", content[:5000])

    llm = ChatOpenAI(
        model=agent['model'],
        api_key=agent['api_key'],
        base_url=os.getenv("OPENROUTER_BASE_URL"),
        temperature=0,
        max_retries=0,  # Disable SDK retries — invoke_llm_with_retry owns all retry logic.
        timeout=15
    )

    try:
        if not trace_id:
            trace_id = str(uuid.uuid4())

        start_time = time.time()
        response = await asyncio.wait_for(
            invoke_llm_with_retry(llm, [HumanMessage(content=prompt)], max_attempts=2, initial_backoff=1.0),
            timeout=25  # Raised from 20s: 2 retries × ~1s backoff + model inference.
                         # asyncio.TimeoutError has an empty str() in Python 3.11+,
                         # so we catch it separately below with a descriptive message.
        )
        latency = int((time.time() - start_time) * 1000)

        match = re.search(r'\{.*\}', response.content, re.DOTALL)
        result = json.loads(match.group()) if match else {"input_type": "transcript", "confidence": 0.5}

        usage = getattr(response, 'usage_metadata', {})
        await log_ai_interaction(
            trace_id=trace_id, project_id=project_id,
            agent_name=agent['name'], model=agent['model'],
            purpose='input_detection',
            input_text=prompt[:1000], output_text=response.content,
            raw_response=response,
            prompt_tokens=usage.get('input_tokens') or usage.get('prompt_tokens') or 0,
            completion_tokens=usage.get('output_tokens') or usage.get('completion_tokens') or 0,
            latency_ms=latency, status='success'
        )

        return result

    except asyncio.TimeoutError:
        # Python 3.11+ asyncio.TimeoutError has an empty str() — log a useful message
        # instead of the confusing '[IMPACT] Input detection LLM failed: . Using heuristic fallback.'
        elapsed = time.time() - start_time if 'start_time' in dir() else 0
        logger.warning(
            f"[IMPACT] Input detection timed out after {elapsed:.1f}s (limit=25s). "
            f"Model '{agent.get('model', 'unknown')}' may be rate-limited. "
            f"Using heuristic fallback."
        )
        return _heuristic_input_detection(content)

    except Exception as e:
        # For all other errors, include a clean preview of the error (not the raw LLM body)
        err_preview = str(e)[:200].replace('\r', '\\r').replace('\n', '\\n') or repr(e)
        logger.warning(f"[IMPACT] Input detection LLM failed: {err_preview}. Using heuristic fallback.")
        return _heuristic_input_detection(content)


def _heuristic_input_detection(content: str) -> Dict[str, Any]:
    """Simple keyword-based fallback when no LLM agent is configured."""
    text = content[:3000].lower()
    transcript_signals = sum(1 for kw in [
        "hi ", "hello", "thanks for joining", "let me", "sure",
        "speaker", "interviewer", "client:", "agent:", "pm:", "dev:"
    ] if kw in text)

    requirement_signals = sum(1 for kw in [
        "requirements", "scope", "functional", "non-functional",
        "user story", "acceptance criteria", "specification", "shall",
        "module", "api endpoint", "database schema"
    ] if kw in text)

    if requirement_signals > transcript_signals:
        return {"input_type": "requirement_document", "confidence": 0.7}
    return {"input_type": "transcript", "confidence": 0.7}
