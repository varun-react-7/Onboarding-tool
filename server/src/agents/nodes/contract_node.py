"""
contract_node.py
================
LangGraph node for AI-powered contract content generation.

Retrieval strategy: BM25 (pg_trgm) + Top-K Semantic + Cohort + Latest-artifact filter

FIX (token bloat): RAG context is now capped at ~6,000 chars total (≈1,500 tokens).
Each node body is trimmed to 400 chars max (summary preferred). This prevents the
60-node × 800-char explosion that was causing 24,000+ prompt tokens.

FIX (SOW/deliverables missing in contract): Two-part fix:
  1. SOW nodes are now given a higher char budget (_MAX_SOW_BODY_CHARS = 1200) so
     scope and deliverables content is not truncated before reaching the AI.
  2. retrieve_sow_scope_and_deliverables() is a new direct-DB fallback used by
     service.py to hard-populate scope_of_work and deliverables from stored SOW nodes
     when the AI returns empty lists for those fields.
"""

import json
import logging
from typing import Dict, Any, List, Tuple

from src.database.db import get_pool

logger = logging.getLogger("contract_node")

# ── Token-budget constants ────────────────────────────────────────────────────
_MAX_NODES          = 20    # was 60 — reduced to limit RAG bloat
_MAX_BODY_CHARS     = 400   # default per-node char budget (non-SOW nodes)
_MAX_SOW_BODY_CHARS = 1200  # FIX: SOW nodes get a larger budget so scope/deliverables
                             # content is not silently truncated before reaching the AI
_MAX_CONTEXT_CHARS  = 8000  # FIX: raised from 6000 → 8000 to accommodate larger SOW excerpts
                             # (~2,000 tokens — well within typical context windows)

# ── Artifact type keywords that identify a SOW document ──────────────────────
_SOW_TYPE_KEYWORDS = ("sow", "statement of work", "statement_of_work")


def _is_sow_artifact(artifact_type: str) -> bool:
    """Return True if the artifact_type string identifies a SOW document."""
    if not artifact_type:
        return False
    at_lower = artifact_type.lower()
    return any(kw in at_lower for kw in _SOW_TYPE_KEYWORDS)


async def retrieve_contract_context(project_id: str) -> str:
    """
    Multi-strategy retrieval of project knowledge for contract generation.

    Strategy:
    1. Cohort filter  — restrict to this project_id only
    2. Latest-artifact filter — per artifact_type, pick only the most recent 'done' artifact
    3. BM25 ordering — order by pg_trgm similarity against common contract keywords
    4. Top-K — hard cap at _MAX_NODES nodes to keep the prompt manageable

    FIX: SOW nodes are given _MAX_SOW_BODY_CHARS instead of _MAX_BODY_CHARS so
    scope-of-work and deliverables content is not truncated before it reaches the AI.

    Returns a formatted string ready for injection into the LLM prompt.
    """
    pool = await get_pool()
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            """
            SELECT
                dn.heading,
                dn.content,
                dn.summary,
                ga.artifact_type,
                similarity(
                    dn.content,
                    'scope deliverables timeline payment requirements architecture'
                ) AS bm25_score
            FROM document_nodes dn
            JOIN generated_artifacts ga ON dn.artifact_id = ga.id
            WHERE
                dn.project_id = $1
                AND ga.status = 'done'
                AND ga.id IN (
                    -- Latest artifact per type (cohort + latest filter)
                    SELECT DISTINCT ON (artifact_type) id
                    FROM generated_artifacts
                    WHERE project_id = $1 AND status = 'done'
                    ORDER BY artifact_type, created_at DESC
                )
            ORDER BY bm25_score DESC, dn.level ASC, dn.path
            LIMIT $2
            """,
            project_id,
            _MAX_NODES,
        )

    if not rows:
        return ""

    parts: List[str] = []
    total_chars = 0

    for r in rows:
        artifact_type = r["artifact_type"] or "DOCUMENT"
        heading = r["heading"] or ""
        content = r["content"] or ""
        summary = r["summary"] or ""

        # FIX: give SOW nodes a larger char budget so scope/deliverables reach the AI
        node_budget = _MAX_SOW_BODY_CHARS if _is_sow_artifact(artifact_type) else _MAX_BODY_CHARS

        # Prefer summary; fall back to truncated content
        if summary and len(summary) <= node_budget:
            body = summary
        elif summary:
            body = summary[:node_budget]
        else:
            body = content[:node_budget]

        chunk = f"[{artifact_type.upper()}] {heading}\n{body}"

        # Respect overall context budget
        if total_chars + len(chunk) > _MAX_CONTEXT_CHARS:
            break

        parts.append(chunk)
        total_chars += len(chunk)

    return "\n\n---\n\n".join(parts)


async def retrieve_contract_context_with_fallback(project_id: str) -> str:
    """
    Same as retrieve_contract_context but does not raise — returns empty string
    if pg_trgm is not available or any other error occurs.
    Falls back to a simpler JOIN query without similarity scoring.
    """
    try:
        ctx = await retrieve_contract_context(project_id)
        if ctx:
            return ctx
    except Exception as exc:
        logger.warning(f"BM25 retrieval failed, falling back to simple JOIN: {exc}")

    # Fallback — no trgm similarity, just latest artifact filter
    try:
        pool = await get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                """
                SELECT dn.heading, dn.content, dn.summary, ga.artifact_type
                FROM document_nodes dn
                JOIN generated_artifacts ga ON dn.artifact_id = ga.id
                WHERE
                    dn.project_id = $1
                    AND ga.status = 'done'
                    AND ga.id IN (
                        SELECT DISTINCT ON (artifact_type) id
                        FROM generated_artifacts
                        WHERE project_id = $1 AND status = 'done'
                        ORDER BY artifact_type, created_at DESC
                    )
                ORDER BY dn.level ASC, dn.path
                LIMIT $2
                """,
                project_id,
                _MAX_NODES,
            )
        if not rows:
            return ""

        parts = []
        total_chars = 0
        for r in rows:
            artifact_type = r["artifact_type"] or "DOCUMENT"
            summary = r["summary"] or ""
            content = r["content"] or ""
            node_budget = _MAX_SOW_BODY_CHARS if _is_sow_artifact(artifact_type) else _MAX_BODY_CHARS
            body = (summary or content)[:node_budget]
            chunk = f"[{artifact_type.upper()}] {r['heading'] or ''}\n{body}"
            if total_chars + len(chunk) > _MAX_CONTEXT_CHARS:
                break
            parts.append(chunk)
            total_chars += len(chunk)

        return "\n\n---\n\n".join(parts)
    except Exception as exc:
        logger.error(f"Fallback retrieval also failed: {exc}")
        return ""


async def retrieve_sow_scope_and_deliverables(project_id: str) -> Tuple[List[str], List[Dict[str, Any]]]:
    """
    FIX: Direct DB fallback that extracts scope_of_work and deliverables from the
    latest stored SOW (or any document that contains scope/deliverable headings)
    for this project.

    Called by service.py after AI generation when scope_of_work or deliverables
    come back as empty lists — so the contract always has real content instead of
    the "Scope to be defined in SOW" placeholder.

    Returns:
        (scope_items, deliverable_items)
        scope_items      — list of strings (one per bullet point / section heading)
        deliverable_items — list of {"name": str, "due_date": str, "description": str}
    """
    try:
        pool = await get_pool()
        async with pool.acquire() as conn:
            # Fetch all nodes from the latest SOW-type artifact for this project
            rows = await conn.fetch(
                """
                SELECT dn.heading, dn.content, dn.summary, dn.level
                FROM document_nodes dn
                JOIN generated_artifacts ga ON dn.artifact_id = ga.id
                WHERE
                    dn.project_id = $1
                    AND ga.status = 'done'
                    AND (
                        ga.artifact_type ILIKE '%sow%'
                        OR ga.artifact_type ILIKE '%statement%of%work%'
                        OR ga.artifact_type ILIKE '%statement_of_work%'
                    )
                    AND ga.id = (
                        SELECT id FROM generated_artifacts
                        WHERE project_id = $1
                          AND status = 'done'
                          AND (
                              artifact_type ILIKE '%sow%'
                              OR artifact_type ILIKE '%statement%of%work%'
                              OR artifact_type ILIKE '%statement_of_work%'
                          )
                        ORDER BY created_at DESC
                        LIMIT 1
                    )
                ORDER BY dn.level ASC, dn.path ASC
                """,
                project_id,
            )

        if not rows:
            # No SOW found — try to pull scope/deliverable headings from any document
            async with pool.acquire() as conn:
                rows = await conn.fetch(
                    """
                    SELECT dn.heading, dn.content, dn.summary, dn.level
                    FROM document_nodes dn
                    JOIN generated_artifacts ga ON dn.artifact_id = ga.id
                    WHERE
                        dn.project_id = $1
                        AND ga.status = 'done'
                        AND (
                            dn.heading ILIKE '%scope%'
                            OR dn.heading ILIKE '%deliverable%'
                            OR dn.heading ILIKE '%objective%'
                        )
                        AND ga.id IN (
                            SELECT DISTINCT ON (artifact_type) id
                            FROM generated_artifacts
                            WHERE project_id = $1 AND status = 'done'
                            ORDER BY artifact_type, created_at DESC
                        )
                    ORDER BY dn.level ASC
                    LIMIT 20
                    """,
                    project_id,
                )

        if not rows:
            logger.warning(f"retrieve_sow_scope_and_deliverables: no SOW/scope nodes found for project {project_id}")
            return [], []

        scope_items: List[str] = []
        deliverable_items: List[Dict[str, Any]] = []

        for r in rows:
            heading = (r["heading"] or "").strip()
            content = (r["content"] or "").strip()
            summary = (r["summary"] or "").strip()
            body    = summary or content

            heading_lower = heading.lower()

            # Classify as deliverable node
            if any(kw in heading_lower for kw in ("deliverable", "milestone", "output", "artifact")):
                # Each non-empty line in this node's content becomes a deliverable entry
                for line in body.splitlines():
                    line = line.strip().lstrip("-•*").strip()
                    if line and len(line) > 5:
                        deliverable_items.append({
                            "name": line[:120],
                            "due_date": "TBD",
                            "description": "",
                        })
                # Also add the heading itself as a scope bullet
                if heading and heading not in scope_items:
                    scope_items.append(heading)

            # Classify as scope node
            elif any(kw in heading_lower for kw in (
                "scope", "objective", "requirement", "feature", "module",
                "phase", "integration", "functionality", "service",
            )):
                if body:
                    # Add the heading as a scope bullet; body as sub-items
                    if heading and heading not in scope_items:
                        scope_items.append(heading)
                    for line in body.splitlines():
                        line = line.strip().lstrip("-•*").strip()
                        if line and len(line) > 8 and line not in scope_items:
                            scope_items.append(line)

            # For all other nodes at level 1-2: add heading as a scope item
            elif r["level"] <= 2 and heading and heading not in scope_items:
                scope_items.append(heading)

        # Deduplicate and cap
        scope_items      = list(dict.fromkeys(scope_items))[:15]
        deliverable_items = list({d["name"]: d for d in deliverable_items}.values())[:20]

        logger.info(
            f"retrieve_sow_scope_and_deliverables: extracted {len(scope_items)} scope items "
            f"and {len(deliverable_items)} deliverables for project {project_id}"
        )
        return scope_items, deliverable_items

    except Exception as exc:
        logger.error(f"retrieve_sow_scope_and_deliverables failed: {exc}", exc_info=True)
        return [], []


def build_contract_prompt(
    system_prompt: str,
    company_config: Dict[str, str],
    client: Dict[str, Any],
    project: Dict[str, Any],
    pricing: Dict[str, Any],
    clauses: List[Dict[str, Any]],
    cfg: Dict[str, Any],
    rag_context: str,
) -> str:
    """
    Assemble the full generation prompt from all contract inputs.

    FIX (missing details): The prompt now explicitly instructs the AI to use
    EXACTLY the values provided, not to invent or omit them.
    """
    clauses_text = "\n".join(
        f"  [{c['category']}] {c['title']}: {c['body']}" for c in clauses
    )
    custom_vars = cfg.get("custom_variables") or {}

    ceo_name = company_config.get("contract_ceo_name", "")
    agency_signatory = cfg.get("signatory_agency_name") or ceo_name
    agency_title = cfg.get("signatory_agency_title") or "CEO"
    client_signatory = cfg.get("signatory_client_name", "")
    client_title = cfg.get("signatory_client_title", "")

    prompt = f"""{system_prompt}

=== MANDATORY INPUT DATA — USE THESE EXACT VALUES, DO NOT SUBSTITUTE OR OMIT ===

COMPANY PROFILE:
Name: {company_config.get('contract_company_name', '')}
Email: {company_config.get('contract_company_email', '')}
Phone: {company_config.get('contract_company_phone', '')}
Address: {company_config.get('contract_company_address', '')}
CEO: {ceo_name}

CLIENT PROFILE:
Name: {client.get('name', '')}
Email: {client.get('email', '')}
Phone: {client.get('phone', '')}
Address: {client.get('address', '')}

PROJECT TIMELINE:
Start: {project.get('start_date', '')}
End: {project.get('end_date', '')}

EFFECTIVE DATE: {cfg.get('effective_date', '')}

PRICING MODEL:
Type: {pricing.get('model_type', '')}
Currency: {pricing.get('currency', 'INR')}
Total: {pricing.get('total_amount', '')}
Tax: {pricing.get('tax_label', 'GST')} {pricing.get('tax_rate', 18)}%
Payment Schedule: {json.dumps(pricing.get('payment_schedule', []))}
Late Penalty: {pricing.get('late_payment_penalty_percent', 2)}% per month

SIGNATORIES:
Agency: {agency_signatory} — {agency_title}
Client: {client_signatory} — {client_title}

LEGAL CLAUSES (copy title and body verbatim into clauses array):
{clauses_text}

CUSTOM VARIABLES: {json.dumps(custom_vars)}
ADDITIONAL TERMS: {cfg.get('additional_terms', '')}

=== PROJECT KNOWLEDGE BASE (extract scope_of_work and deliverables from this) ===
{rag_context}

=== INSTRUCTIONS ===
Generate a contract JSON object. Rules:
1. parties.agency MUST use the COMPANY PROFILE values above exactly.
2. parties.client MUST use the CLIENT PROFILE values above exactly.
3. timeline MUST use the PROJECT TIMELINE values above exactly.
4. signatories MUST use the SIGNATORIES values above exactly.
5. Extract scope_of_work (5-10 bullet strings) from the PROJECT KNOWLEDGE BASE above.
   scope_of_work MUST be a non-empty JSON array of strings — NEVER return [].
6. Extract deliverables (list of objects with name, due_date, description) from the
   PROJECT KNOWLEDGE BASE. deliverables MUST be a non-empty JSON array — NEVER return [].
7. If the knowledge base does not clearly list deliverables, infer them from the scope.
8. Return ONLY the JSON object — no markdown fences, no extra text.

Return only the JSON object now.
"""
    return prompt


# ── LangGraph-compatible node wrapper ────────────────────────────────────────

async def generate_contract_content_node(state: Dict[str, Any]) -> Dict[str, Any]:
    """
    Thin LangGraph node wrapper.
    """
    project_id = state["project_id"]

    rag_context = await retrieve_contract_context_with_fallback(project_id)
    state["rag_context"] = rag_context

    prompt = build_contract_prompt(
        system_prompt=state.get("system_prompt", ""),
        company_config=state["company_config"],
        client=state["client"],
        project=state["project"],
        pricing=state["pricing"],
        clauses=state["clauses"],
        cfg=state["contract_config"],
        rag_context=rag_context,
    )
    state["generated_prompt"] = prompt
    return state
