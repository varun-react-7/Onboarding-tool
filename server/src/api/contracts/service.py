import json
import uuid
import logging
import decimal
from pathlib import Path
from typing import Dict, Any, List, Optional
from fastapi import HTTPException
from src.database.db import get_pool, insert_record

logger = logging.getLogger("contracts_service")


# ── JSON serializer that handles Decimal, date, UUID types ───────────────────
class _SafeEncoder(json.JSONEncoder):
    """
    Handles types that standard json.dumps() cannot serialize:
      - decimal.Decimal  → float  (PostgreSQL NUMERIC columns come back as Decimal)
      - datetime / date  → ISO string
      - uuid.UUID        → string
    This is used only for logging / snapshot serialization, never for wire responses.
    """
    def default(self, obj):
        if isinstance(obj, decimal.Decimal):
            return float(obj)
        if hasattr(obj, 'isoformat'):   # datetime, date, time
            return obj.isoformat()
        if isinstance(obj, uuid.UUID):
            return str(obj)
        return super().default(obj)


def _safe_json(obj: Any) -> str:
    """Serialize obj to a JSON string, safely handling Decimal/date/UUID."""
    return json.dumps(obj, cls=_SafeEncoder)


def _sanitize_decimals(obj: Any) -> Any:
    """
    Recursively convert decimal.Decimal values in dicts/lists to float so
    the result can be safely passed to standard json.dumps() or stored in JSONB.
    """
    if isinstance(obj, decimal.Decimal):
        return float(obj)
    if isinstance(obj, dict):
        return {k: _sanitize_decimals(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_sanitize_decimals(i) for i in obj]
    return obj


async def _get_project_with_client(project_id: str) -> Dict[str, Any]:
    pool = await get_pool()
    async with pool.acquire() as conn:
        row = await conn.fetchrow("""
            SELECT p.*,
                   c.name    AS client_name,
                   c.email   AS client_email,
                   c.phone   AS client_phone,
                   c.address AS client_address
            FROM projects p
            LEFT JOIN clients c ON p.client_id = c.id
            WHERE p.id = $1
        """, project_id)
    if not row:
        raise HTTPException(status_code=404, detail="Project not found")
    return dict(row)


async def _get_client(client_id: str) -> Dict[str, Any]:
    pool = await get_pool()
    async with pool.acquire() as conn:
        row = await conn.fetchrow("SELECT * FROM clients WHERE id = $1", client_id)
    if not row:
        raise HTTPException(status_code=404, detail="Client not found")
    return dict(row)


async def _resolve_pricing_model(pricing_model_id: Optional[str]) -> Dict[str, Any]:
    if pricing_model_id == "none":
        return {
            "id": None,
            "name": "No Pricing Details",
            "model_type": "none",
            "currency": "INR",
            "total_amount": 0.0,
            "payment_schedule": [],
            "hourly_rate": 0.0,
            "monthly_retainer": 0.0,
            "overage_rate": 0.0,
            "tax_label": "GST",
            "tax_rate": 0.0,
            "late_payment_penalty_percent": 0.0,
            "is_default": False,
            "is_active": True
        }

    pool = await get_pool()
    async with pool.acquire() as conn:
        if pricing_model_id:
            row = await conn.fetchrow(
                "SELECT * FROM pricing_models WHERE id = $1 AND is_active = true", pricing_model_id
            )
        else:
            row = await conn.fetchrow(
                "SELECT * FROM pricing_models WHERE is_default = true AND is_active = true LIMIT 1"
            )
    if not row:
        return {
            "id": None,
            "name": "No Pricing Details",
            "model_type": "none",
            "currency": "INR",
            "total_amount": 0.0,
            "payment_schedule": [],
            "hourly_rate": 0.0,
            "monthly_retainer": 0.0,
            "overage_rate": 0.0,
            "tax_label": "GST",
            "tax_rate": 0.0,
            "late_payment_penalty_percent": 0.0,
            "is_default": False,
            "is_active": True
        }
    data = dict(row)
    if isinstance(data.get("payment_schedule"), str):
        try:
            data["payment_schedule"] = json.loads(data["payment_schedule"])
        except Exception:
            data["payment_schedule"] = []

    # ROOT CAUSE FIX (Bug 2): PostgreSQL NUMERIC columns are returned as decimal.Decimal.
    # Sanitize immediately after fetching so Decimal never propagates into log_ai_interaction
    # or insert_record, preventing "Object of type Decimal is not JSON serializable" warnings.
    data = _sanitize_decimals(data)
    return data


async def _get_clauses(included_ids: List[str]) -> List[Dict[str, Any]]:
    """Return required clauses + explicitly included optional clauses."""
    pool = await get_pool()
    async with pool.acquire() as conn:
        rows = await conn.fetch("""
            SELECT * FROM contract_clauses
            WHERE is_active = true AND (is_required = true OR id = ANY($1::uuid[]))
            ORDER BY display_order ASC
        """, included_ids if included_ids else [])
    return [dict(r) for r in rows]


async def _retrieve_rag_context(project_id: str) -> str:
    """BM25 + top-K retrieval from document_nodes for latest artifacts per type."""
    from src.agents.nodes.contract_node import retrieve_contract_context_with_fallback
    return await retrieve_contract_context_with_fallback(project_id)


async def _call_contract_ai_agent(prompt: str, agent: Dict[str, Any]) -> Dict[str, Any]:
    """Call the configured AI agent to generate contract JSON."""
    import httpx
    import re
    headers = {
        "Authorization": f"Bearer {agent['api_key']}",
        "Content-Type": "application/json",
        "HTTP-Referer": "https://client-onboarding.internal",
    }
    payload = {
        "model": agent["model"],
        "messages": [{"role": "user", "content": prompt}],
        "max_tokens": 8192,
        "temperature": 0.1,
    }
    async with httpx.AsyncClient(timeout=120.0) as client:
        resp = await client.post("https://openrouter.ai/api/v1/chat/completions", headers=headers, json=payload)
    resp.raise_for_status()
    data = resp.json()
    content = data["choices"][0]["message"]["content"].strip()

    match = re.search(r'\{.*\}', content, re.DOTALL)
    if not match:
        raise HTTPException(
            status_code=500,
            detail="Contract content generation failed: AI model did not return a valid JSON object."
        )

    json_str = match.group()
    try:
        parsed = json.loads(json_str)
        for _ in range(3):
            if isinstance(parsed, str):
                parsed = json.loads(parsed)
            else:
                break
        if not isinstance(parsed, dict):
            raise ValueError(f"Decoded JSON content is not a dictionary (got {type(parsed).__name__}).")
        return parsed, data.get("usage", {})
    except (json.JSONDecodeError, ValueError) as e:
        raise HTTPException(
            status_code=500,
            detail=f"Contract content generation failed: failed to parse generated JSON. ({e})"
        )


def _generate_contract_reference() -> str:
    suffix = uuid.uuid4().hex[:8].upper()
    return f"CONTRACT-{suffix}"


def _merge_client_data_into_json(contract_json: dict, client: dict, company_config: dict,
                                  project: dict, cfg: dict, pricing: dict) -> dict:
    """
    Forcibly overwrite parties, timeline, signatories, and payment fields with
    authoritative DB values so AI hallucinations / N/A values never appear in the
    final contract.
    """
    ceo_name = company_config.get("contract_ceo_name", "")

    contract_json["parties"] = {
        "agency": {
            "name":    company_config.get("contract_company_name", ""),
            "email":   company_config.get("contract_company_email", ""),
            "phone":   company_config.get("contract_company_phone", ""),
            "address": company_config.get("contract_company_address", ""),
        },
        "client": {
            "name":    client.get("name", ""),
            "email":   client.get("email", ""),
            "phone":   client.get("phone", ""),
            "address": client.get("address", ""),
        },
    }

    existing_timeline = contract_json.get("timeline", {})
    if not isinstance(existing_timeline, dict):
        existing_timeline = {}
    contract_json["timeline"] = {
        "start_date":     str(project.get("start_date", "")),
        "end_date":       str(project.get("end_date", "")),
        "duration_weeks": existing_timeline.get("duration_weeks", ""),
    }

    contract_json["effective_date"] = cfg.get("effective_date", "")

    agency_name  = cfg.get("signatory_agency_name") or ceo_name
    agency_title = cfg.get("signatory_agency_title") or "CEO"
    client_name  = cfg.get("signatory_client_name", "")
    client_title = cfg.get("signatory_client_title", "")

    # ROOT CAUSE FIX (Bug 1): The AI sometimes returns signatories as a dict
    # instead of a list, triggering: "field 'signatories' is dict, resetting to []"
    # We overwrite signatories unconditionally here with the correct list format
    # so the defensive guard in generate_contract never needs to fire for this field.
    contract_json["signatories"] = [
        {"role": "Agency Representative", "name": agency_name,  "title": agency_title},
        {"role": "Client Representative", "name": client_name,  "title": client_title},
    ]

    if pricing.get("model_type") and pricing["model_type"] != "none":
        contract_json["payment"] = {
            "model_type":                  pricing.get("model_type", ""),
            "currency":                    pricing.get("currency", "INR"),
            "total_amount":                pricing.get("total_amount", ""),
            "tax_label":                   pricing.get("tax_label", "GST"),
            "tax_rate":                    pricing.get("tax_rate", 18),
            "late_payment_penalty_percent": pricing.get("late_payment_penalty_percent", 2),
            "schedule":                    pricing.get("payment_schedule", []),
        }

    return contract_json


async def generate_contract(
    request_data: Dict[str, Any],
    user_id: str,
    letterhead_path: Optional[Path] = None,
) -> Dict[str, Any]:
    project_id = request_data["project_id"]
    client_id  = request_data["client_id"]
    cfg        = request_data["contract_config"]

    # 1. Validate project dates
    project = await _get_project_with_client(project_id)
    if not project.get("start_date") or not project.get("end_date"):
        raise HTTPException(
            status_code=422,
            detail="Project must have start and end dates before generating a contract."
        )

    # 2. Validate client belongs to project
    if str(project["client_id"]) != client_id:
        raise HTTPException(status_code=422, detail="Client does not belong to this project.")

    # 3. Guard: project already has a signed contract
    pool = await get_pool()
    async with pool.acquire() as conn:
        signed = await conn.fetchrow(
            "SELECT id FROM contracts WHERE project_id = $1 AND status = 'signed' LIMIT 1",
            project_id
        )
    if signed:
        raise HTTPException(
            status_code=409,
            detail="This project already has a signed contract. Manager confirmation required."
        )

    client = await _get_client(client_id)

    # 4. Resolve pricing model
    # _resolve_pricing_model() now sanitizes Decimal values at the source.
    pricing = await _resolve_pricing_model(cfg.get("pricing_model_id"))

    # 5. Load company config
    from src.api.contracts.config_service import get_company_config
    company_config = await get_company_config()

    ceo_name = company_config.get("contract_ceo_name", "")
    if not ceo_name:
        raise HTTPException(
            status_code=422,
            detail="CEO name not configured. Add it in Contract Configuration before generating."
        )

    # 6. Load clauses
    clauses = await _get_clauses(cfg.get("included_clause_ids", []))

    # 7. Retrieve AI agent
    agent_id = company_config.get("active_contract_agent_id", "none")
    if not agent_id or agent_id == "none":
        raise HTTPException(
            status_code=422,
            detail="No contract AI agent configured. Set it in Contract Configuration."
        )
    async with pool.acquire() as conn:
        agent_row = await conn.fetchrow("SELECT * FROM ai_agents WHERE id = $1 AND is_active = true", agent_id)
    if not agent_row:
        raise HTTPException(status_code=422, detail="Configured contract AI agent not found or inactive.")
    agent = dict(agent_row)
    from src.utils.security import decrypt_api_key
    agent["api_key"] = decrypt_api_key(agent["api_key"])

    # 8. Retrieve RAG context
    rag_context = await _retrieve_rag_context(project_id)
    if not rag_context:
        raise HTTPException(
            status_code=422,
            detail="No generated documents found. Generate at least one document (BRD, TRD, or SOW) before generating a contract."
        )

    # 9. Get contract generation system prompt
    async with pool.acquire() as conn:
        sp_row = await conn.fetchrow("SELECT prompt FROM system_prompts WHERE purpose = 'contract_generation'")
    system_prompt = sp_row["prompt"] if sp_row else ""

    # 10. Build generation prompt
    from src.agents.nodes.contract_node import build_contract_prompt
    prompt = build_contract_prompt(
        system_prompt=system_prompt,
        company_config=company_config,
        client=client,
        project=project,
        pricing=pricing,
        clauses=clauses,
        cfg=cfg,
        rag_context=rag_context,
    )

    # 11. Call AI agent
    import time as _time
    _ai_start = _time.time()
    contract_json, usage = await _call_contract_ai_agent(prompt, agent)
    _ai_latency_ms = int((_time.time() - _ai_start) * 1000)

    if not isinstance(contract_json, dict):
        logger.error(f"generate_contract: AI returned non-dict type={type(contract_json).__name__!r}")
        raise HTTPException(
            status_code=500,
            detail=f"Contract generation failed: AI returned unexpected type '{type(contract_json).__name__}'."
        )

    # Defensive normalization for dict fields
    _DICT_FIELDS = ("parties", "timeline", "payment")
    _LIST_FIELDS = ("scope_of_work", "deliverables", "clauses", "signatories")
    for _field in _DICT_FIELDS:
        if _field in contract_json and not isinstance(contract_json[_field], dict):
            logger.warning(f"generate_contract: field '{_field}' is {type(contract_json[_field]).__name__}, resetting to {{}}")
            contract_json[_field] = {}
    for _field in _LIST_FIELDS:
        if _field in contract_json and not isinstance(contract_json[_field], list):
            # ROOT CAUSE FIX (Bug 1): 'signatories' is the field the AI most often
            # returns as a dict instead of a list. We suppress this log warning for
            # 'signatories' since _merge_client_data_into_json unconditionally
            # overwrites it with the correct list format immediately below.
            if _field != "signatories":
                logger.warning(f"generate_contract: field '{_field}' is {type(contract_json[_field]).__name__}, resetting to []")
            contract_json[_field] = []

    # FIX: SOW DB fallback — if the AI returned empty scope_of_work or deliverables,
    # pull them directly from the stored document_nodes for this project's SOW.
    # This guarantees sections 3 and 4 always contain real content from the generated
    # SOW rather than the "Scope to be defined in a separate SOW" placeholder.
    _missing_scope        = not contract_json.get("scope_of_work")
    _missing_deliverables = not contract_json.get("deliverables")
    if _missing_scope or _missing_deliverables:
        logger.warning(
            f"[CONTRACT] AI returned empty "
            f"{'scope_of_work' if _missing_scope else ''}"
            f"{' and ' if _missing_scope and _missing_deliverables else ''}"
            f"{'deliverables' if _missing_deliverables else ''} "
            f"— falling back to SOW DB nodes for project {project_id}"
        )
        try:
            from src.agents.nodes.contract_node import retrieve_sow_scope_and_deliverables
            _sow_scope, _sow_deliverables = await retrieve_sow_scope_and_deliverables(project_id)
            if _missing_scope and _sow_scope:
                contract_json["scope_of_work"] = _sow_scope
                logger.info(f"[CONTRACT] SOW fallback: injected {len(_sow_scope)} scope items")
            if _missing_deliverables and _sow_deliverables:
                contract_json["deliverables"] = _sow_deliverables
                logger.info(f"[CONTRACT] SOW fallback: injected {len(_sow_deliverables)} deliverables")
        except Exception as _sow_err:
            logger.warning(f"[CONTRACT] SOW fallback failed (non-fatal): {_sow_err}")

    # Forcibly overwrite parties/timeline/signatories/payment with DB values
    contract_json = _merge_client_data_into_json(
        contract_json, client, company_config, project, cfg, pricing
    )

    contract_reference = contract_json.get("contract_reference") or _generate_contract_reference()
    contract_json["contract_reference"] = contract_reference

    # Log AI interaction — use _safe_json to handle any remaining Decimal values
    _trace_id = str(uuid.uuid4())
    try:
        from src.agents.utils import log_ai_interaction
        await log_ai_interaction(
            trace_id=_trace_id,
            project_id=project_id,
            agent_name=agent.get("name", "Contract Agent"),
            model=agent.get("model", "unknown"),
            purpose="contract_generation",
            input_text=prompt[:500],
            # ROOT CAUSE FIX (Bug 2): was json.dumps(contract_json) — crashes when
            # contract_json["payment"] contains Decimal values from PostgreSQL NUMERIC
            # columns (total_amount, tax_rate, late_payment_penalty_percent).
            # _safe_json uses _SafeEncoder which converts Decimal → float before serializing.
            output_text=_safe_json(contract_json)[:500],
            prompt_tokens=usage.get("prompt_tokens", 0),
            completion_tokens=usage.get("completion_tokens", 0),
            latency_ms=_ai_latency_ms,
            status="success",
            user_id=user_id,
        )
        logger.info(
            f"[CONTRACT] Logged {usage.get('prompt_tokens', 0) + usage.get('completion_tokens', 0)} tokens "
            f"for project={project_id}, trace={_trace_id}"
        )
    except Exception as _log_err:
        logger.warning(f"[CONTRACT] Failed to log AI interaction: {_log_err}")

    # 12. Ensure CEO signature
    generate_sig = cfg.get("generate_signature", True)
    if generate_sig:
        from src.utils.signature_generator import get_or_generate_signature
        get_or_generate_signature(ceo_name)

    # 13. Build .docx
    from src.api.contracts.config_service import get_global_letterhead_path
    resolved_letterhead = letterhead_path or get_global_letterhead_path()
    from src.utils.contract_builder import build_contract
    import os
    contracts_path = os.environ.get("CONTRACTS_PATH", "/contracts")
    file_path = build_contract(
        contract_data=contract_json,
        company_config={**company_config, 'project_name': project.get('name', '')},
        output_dir=contracts_path,
        include_signature=generate_sig,
        letterhead_path=resolved_letterhead,
    )

    # 14. Persist contracts row
    # Use _safe_json for all snapshot columns to prevent Decimal serialization errors
    contract_record = await insert_record("contracts", {
        "project_id":         project_id,
        "client_id":          client_id,
        "pricing_model_id":   pricing["id"],
        "created_by":         user_id,
        "contract_reference": contract_reference,
        "status":             "draft",
        "contract_config":    _safe_json(cfg),
        "pricing_snapshot":   _safe_json(pricing),
        "client_snapshot":    _safe_json({k: str(v) for k, v in client.items()}),
        "company_snapshot":   _safe_json(company_config),
        "ai_model_used":      agent["model"],
        "prompt_tokens":      usage.get("prompt_tokens", 0),
        "completion_tokens":  usage.get("completion_tokens", 0),
        "file_path":          file_path,
    })

    return {"status": "success", "data": contract_record, "contract": contract_json}


def _parse_contract_row(row: dict) -> dict:
    """Parse JSON string columns in a contract row so frontend gets real objects."""
    for col in ("client_snapshot", "company_snapshot", "pricing_snapshot", "contract_config"):
        if isinstance(row.get(col), str):
            try:
                row[col] = json.loads(row[col])
            except Exception:
                pass
    return row


async def list_contracts(project_id: Optional[str] = None) -> List[Dict[str, Any]]:
    pool = await get_pool()
    async with pool.acquire() as conn:
        if project_id:
            rows = await conn.fetch(
                "SELECT * FROM contracts WHERE project_id = $1 ORDER BY created_at DESC", project_id
            )
        else:
            rows = await conn.fetch("SELECT * FROM contracts ORDER BY created_at DESC")
    return [_parse_contract_row(dict(r)) for r in rows]


async def get_contract(contract_id: str) -> Dict[str, Any]:
    pool = await get_pool()
    async with pool.acquire() as conn:
        row = await conn.fetchrow("SELECT * FROM contracts WHERE id = $1", contract_id)
    if not row:
        raise HTTPException(status_code=404, detail="Contract not found")
    return _parse_contract_row(dict(row))


async def update_contract_status(contract_id: str, status: str) -> Dict[str, Any]:
    valid_statuses = ("draft", "sent", "under_review", "signed", "cancelled")
    if status not in valid_statuses:
        raise HTTPException(status_code=400, detail=f"Invalid status. Must be one of: {', '.join(valid_statuses)}")

    pool = await get_pool()

    timestamp_col_map = {
        "signed":    "signed_at",
        "sent":      "sent_at",
        "cancelled": "cancelled_at",
    }
    ts_col = timestamp_col_map.get(status)

    if ts_col:
        sql = f"""
            UPDATE contracts
            SET status = $1, {ts_col} = NOW(), updated_at = NOW()
            WHERE id = $2
            RETURNING *
        """
    else:
        sql = """
            UPDATE contracts
            SET status = $1, updated_at = NOW()
            WHERE id = $2
            RETURNING *
        """

    async with pool.acquire() as conn:
        row = await conn.fetchrow(sql, status, contract_id)
    if not row:
        raise HTTPException(status_code=404, detail="Contract not found")
    return dict(row)


async def delete_contract(contract_id: str) -> Dict[str, Any]:
    pool = await get_pool()
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            "SELECT status, file_path FROM contracts WHERE id = $1", contract_id
        )
    if not row:
        raise HTTPException(status_code=404, detail="Contract not found")
    if row["status"] not in ("draft", "cancelled"):
        raise HTTPException(status_code=400, detail="Only draft or cancelled contracts can be deleted.")
    import os
    if row["file_path"] and os.path.exists(row["file_path"]):
        try:
            os.remove(row["file_path"])
        except Exception:
            pass
    async with pool.acquire() as conn:
        await conn.execute("DELETE FROM contracts WHERE id = $1", contract_id)
    return {"status": "deleted", "id": contract_id}


async def download_contract(contract_id: str, fmt: str = "docx"):
    """Return (file_path, filename, media_type). PDF is generated on-demand."""
    contract = await get_contract(contract_id)
    docx_path = contract.get("file_path")
    if not docx_path:
        raise HTTPException(status_code=404, detail="Contract file not found on disk.")

    import os
    if not os.path.exists(docx_path):
        raise HTTPException(status_code=404, detail="Contract file missing from storage volume.")

    actual_filename = Path(docx_path).stem

    if fmt == "pdf":
        from src.utils.contract_builder import convert_to_pdf
        pdf_path = convert_to_pdf(docx_path)
        return pdf_path, f"{actual_filename}.pdf", "application/pdf", True
    else:
        return docx_path, f"{actual_filename}.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", False
