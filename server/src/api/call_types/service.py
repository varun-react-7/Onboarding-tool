from typing import List, Dict, Any, Optional
from datetime import datetime
from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import func
from src.database.db import get_pool
from src.database.models import CallType, CallTypeParameter
import logging

logger = logging.getLogger("onboarding_call_types_service")

def to_dict(instance):
    if instance is None:
        return None
    return {c.name: getattr(instance, c.name) for c in instance.__table__.columns}


class CallTypeService:

    # ─── Call Types CRUD ──────────────────────────────────────────────────────

    @staticmethod
    async def list_call_types(db: AsyncSession) -> List[Dict[str, Any]]:
        stmt = (
            select(
                CallType,
                func.count(CallTypeParameter.id).label("parameter_count")
            )
            .outerjoin(CallTypeParameter, CallTypeParameter.call_type_id == CallType.id)
            .group_by(CallType.id)
            .order_by(CallType.display_order.asc(), CallType.created_at.asc())
        )
        result = await db.execute(stmt)
        rows = result.all()
        
        output = []
        for call_type, param_count in rows:
            d = to_dict(call_type)
            d["parameter_count"] = param_count
            output.append(d)
        return output

    @staticmethod
    async def get_call_type(db: AsyncSession, call_type_id: str) -> Dict[str, Any]:
        import uuid
        uid = uuid.UUID(call_type_id) if isinstance(call_type_id, str) else call_type_id
        result = await db.execute(select(CallType).filter(CallType.id == uid))
        ct = result.scalars().first()
        if not ct:
            raise HTTPException(status_code=404, detail="Call type not found")
        return to_dict(ct)

    @staticmethod
    async def create_call_type(db: AsyncSession, data: Dict[str, Any]) -> Dict[str, Any]:
        ct = CallType(
            name=data["name"],
            description=data.get("description"),
            color=data.get("color", "#38bdf8"),
            icon=data.get("icon", "phone"),
            is_active=data.get("is_active", True),
            display_order=data.get("display_order", 0)
        )
        db.add(ct)
        await db.commit()
        await db.refresh(ct)
        return to_dict(ct)

    @staticmethod
    async def update_call_type(db: AsyncSession, call_type_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        import uuid
        uid = uuid.UUID(call_type_id) if isinstance(call_type_id, str) else call_type_id
        result = await db.execute(select(CallType).filter(CallType.id == uid))
        ct = result.scalars().first()
        if not ct:
            raise HTTPException(status_code=404, detail="Call type not found")

        fields = {k: v for k, v in data.items() if v is not None}
        if not fields:
            return to_dict(ct)

        for k, v in fields.items():
            if hasattr(ct, k):
                setattr(ct, k, v)

        ct.updated_at = datetime.utcnow()
        await db.commit()
        await db.refresh(ct)
        return to_dict(ct)

    @staticmethod
    async def delete_call_type(db: AsyncSession, call_type_id: str) -> Dict[str, Any]:
        import uuid
        uid = uuid.UUID(call_type_id) if isinstance(call_type_id, str) else call_type_id
        result = await db.execute(select(CallType).filter(CallType.id == uid))
        ct = result.scalars().first()
        if ct:
            await db.delete(ct)
            await db.commit()
        return {"status": "deleted", "id": call_type_id}

    # ─── Parameters CRUD ──────────────────────────────────────────────────────

    @staticmethod
    async def list_parameters(db: AsyncSession, call_type_id: str) -> List[Dict[str, Any]]:
        import uuid
        uid = uuid.UUID(call_type_id) if isinstance(call_type_id, str) else call_type_id
        result = await db.execute(
            select(CallTypeParameter)
            .filter(CallTypeParameter.call_type_id == uid)
            .order_by(CallTypeParameter.display_order.asc(), CallTypeParameter.created_at.asc())
        )
        params = result.scalars().all()
        return [to_dict(p) for p in params]

    @staticmethod
    async def create_parameter(db: AsyncSession, call_type_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        import uuid
        uid = uuid.UUID(call_type_id) if isinstance(call_type_id, str) else call_type_id
        param = CallTypeParameter(
            call_type_id=uid,
            parameter_key=data["parameter_key"],
            label=data["label"],
            description=data.get("description"),
            prompt_fragment=data["prompt_fragment"],
            parameter_type=data.get("parameter_type", "evaluation"),
            is_required=data.get("is_required", True),
            display_order=data.get("display_order", 0)
        )
        db.add(param)
        await db.commit()
        await db.refresh(param)
        return to_dict(param)

    @staticmethod
    async def update_parameter(db: AsyncSession, parameter_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
        import uuid
        uid = uuid.UUID(parameter_id) if isinstance(parameter_id, str) else parameter_id
        result = await db.execute(select(CallTypeParameter).filter(CallTypeParameter.id == uid))
        param = result.scalars().first()
        if not param:
            raise HTTPException(status_code=404, detail="Parameter not found")

        fields = {k: v for k, v in data.items() if v is not None}
        if not fields:
            raise HTTPException(status_code=400, detail="No fields to update")

        for k, v in fields.items():
            if hasattr(param, k):
                setattr(param, k, v)

        param.updated_at = datetime.utcnow()
        await db.commit()
        await db.refresh(param)
        return to_dict(param)

    @staticmethod
    async def delete_parameter(db: AsyncSession, parameter_id: str) -> Dict[str, Any]:
        import uuid
        uid = uuid.UUID(parameter_id) if isinstance(parameter_id, str) else parameter_id
        result = await db.execute(select(CallTypeParameter).filter(CallTypeParameter.id == uid))
        param = result.scalars().first()
        if param:
            await db.delete(param)
            await db.commit()
        return {"status": "deleted", "id": parameter_id}

    # ─── Analysis ─────────────────────────────────────────────────────────────

    @staticmethod
    async def get_analysis_for_document(document_id: str) -> Optional[Dict[str, Any]]:
        pool = await get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow("""
                SELECT ta.*, ct.name AS call_type_name, ct.color AS call_type_color
                FROM transcript_analysis ta
                LEFT JOIN call_types ct ON ta.call_type_id = ct.id
                WHERE ta.document_id = $1::uuid
                ORDER BY ta.created_at DESC LIMIT 1
            """, document_id)
        return dict(row) if row else None

    @staticmethod
    async def get_analysis_for_project(project_id: str) -> List[Dict[str, Any]]:
        """Return all analyses for a project (used in document generation AI Suggestions panel)."""
        pool = await get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch("""
                SELECT ta.*, d.name AS document_name,
                       ct.name AS call_type_name, ct.color AS call_type_color, ct.icon AS call_type_icon
                FROM transcript_analysis ta
                JOIN documents d ON ta.document_id = d.id
                LEFT JOIN call_types ct ON ta.call_type_id = ct.id
                WHERE ta.project_id = $1::uuid
                ORDER BY ta.created_at DESC
            """, project_id)
        return [dict(r) for r in rows]

    @staticmethod
    async def run_transcript_analysis(document_id: str, project_id: str) -> Dict[str, Any]:
        """
        Trigger AI analysis on a document using its detected call type parameters.
        Called automatically after upload categorisation, or manually via API.
        """
        import json
        import uuid as uuid_lib
        from src.agents.utils import get_agent_for_purpose, log_ai_interaction
        from src.database.db import query_one
        import asyncio, time, re

        pool = await get_pool()

        # 1. Fetch document + current category/call_type
        async with pool.acquire() as conn:
            doc = await conn.fetchrow("""
                SELECT d.*, ct.id AS call_type_id, ct.name AS call_type_name,
                       ct.description AS call_type_description
                FROM documents d
                LEFT JOIN call_types ct ON d.call_type_id = ct.id
                WHERE d.id = $1::uuid
            """, document_id)

        if not doc:
            raise HTTPException(status_code=404, detail="Document not found")

        # 2. Match call type by category name if call_type_id not directly linked
        call_type_id = doc.get("call_type_id")
        call_type_name = doc.get("call_type_name") or doc.get("category") or "General"
        call_type_description = doc.get("call_type_description") or ""

        if not call_type_id and doc.get("category"):
            async with pool.acquire() as conn:
                ct_row = await conn.fetchrow(
                    "SELECT * FROM call_types WHERE name ILIKE $1 AND is_active = true LIMIT 1",
                    doc["category"]
                )
            if ct_row:
                call_type_id = str(ct_row["id"])
                call_type_name = ct_row["name"]
                call_type_description = ct_row["description"] or ""

        # 3. Fetch parameters for this call type
        parameters = []
        if call_type_id:
            async with pool.acquire() as conn:
                param_rows = await conn.fetch("""
                    SELECT * FROM call_type_parameters
                    WHERE call_type_id = $1::uuid AND is_required = true
                    ORDER BY display_order ASC
                """, call_type_id)
            parameters = [dict(r) for r in param_rows]

        # 4. Build parameters block for prompt
        parameters_block = "\n".join([
            f"- [{p['parameter_type'].upper()}] {p['label']}: {p['prompt_fragment']}"
            for p in parameters
        ]) if parameters else "- Provide general feedback on call quality and communication."

        # 5. Fetch transcript content
        async with pool.acquire() as conn:
            node_rows = await conn.fetch("""
                SELECT content FROM document_nodes
                WHERE document_id = $1::uuid
                ORDER BY path ASC
            """, document_id)

        transcript = "\n\n".join([r["content"] for r in node_rows])
        if not transcript and doc.get("storage_path"):
            # FIX Bug-3: use resolve_storage_path() so relative, absolute-Unix, and
            # legacy Windows paths all resolve correctly in Docker/production.
            # The old os.path.join(STORAGE_PATH, storage_path) only worked when
            # storage_path was a bare filename — it silently broke for every other
            # format, leaving transcript empty and causing a 500 error downstream.
            from src.database.db import resolve_storage_path
            try:
                full_path = resolve_storage_path(doc["storage_path"])
                if full_path.exists():
                    with open(full_path, "r", encoding="utf-8") as f:
                        transcript = f.read()
                    logger.info(f"[ANALYSIS] Loaded transcript from filesystem fallback: {full_path}")
                else:
                    logger.warning(f"[ANALYSIS] Filesystem fallback path not found: {full_path}")
            except Exception as _fs_err:
                logger.warning(f"[ANALYSIS] Filesystem fallback failed: {_fs_err}")

        if not transcript:
            return {"error": "No transcript content found for analysis."}

        # Pass 0: Detect input type (transcript vs requirement_document)
        try:
            from src.agents.nodes.impact_analysis import detect_input_type
            input_detection = await detect_input_type(transcript, project_id=project_id)
            input_type = input_detection.get("input_type", "transcript")
        except Exception as detect_err:
            logger.warning(f"Pass 0 input detection failed: {detect_err}")
            input_type = "transcript"

        logger.info(f"[PASS 0] Detected document {document_id} input_type = {input_type}")

        if input_type == "requirement_document":
            call_type_name = "Requirement Audit"
            prompt_record = await query_one(
                "SELECT prompt FROM public.system_prompts WHERE purpose = 'requirement_audit'"
            )
            prompt_template = prompt_record["prompt"] if prompt_record else (
                "You are an expert systems analyst auditing a Project Requirement Document.\n\n"
                "REQUIREMENTS TEXT:\n{transcript}\n\n"
                "TASK:\n"
                "Perform a thorough quality and completeness audit of the uploaded requirements.\n\n"
                "Return ONLY a JSON object with this exact structure:\n"
                "{\n"
                '  "what_you_did": "2-3 sentence executive summary of the project scope and key objectives as defined by the requirements.",\n'
                '  "mistakes": ["specific ambiguity, contradiction, or missing detail 1", "specific ambiguity, contradiction, or missing detail 2"],\n'
                '  "pros": ["well-defined aspect or strong point 1", "well-defined aspect or strong point 2"],\n'
                '  "cons": ["outstanding gap, technical risk, or critical concern 1", "outstanding gap, technical risk, or critical concern 2"],\n'
                '  "avoid_next_time": ["implementation risk or trap to avoid 1", "implementation risk or trap to avoid 2"],\n'
                '  "parameter_scores": {"Clarity": "Brief evaluation score", "Completeness": "Brief evaluation score", "Feasibility": "Brief evaluation score"},\n'
                '  "overall_rating": "X/10",\n'
                '  "next_steps": ["immediate question/clarification for the client 1", "immediate question/clarification for the client 2"]\n'
                "}"
            )
            full_prompt = prompt_template.replace("{transcript}", transcript[:12000])
        else:
            # 6. Fetch prompt template
            prompt_record = await query_one(
                "SELECT prompt FROM public.system_prompts WHERE purpose = 'transcript_analysis'"
            )
            prompt_template = prompt_record["prompt"] if prompt_record else (
                "Analyse this {call_type_name} transcript against these parameters:\n{parameters_block}\n\n"
                "TRANSCRIPT:\n{transcript}\n\n"
                "Return JSON: {\"what_you_did\": \"\", \"mistakes\": [], \"pros\": [], \"cons\": [], "
                "\"avoid_next_time\": [], \"parameter_scores\": {}, \"overall_rating\": \"0/10\", \"next_steps\": []}"
            )

            full_prompt = prompt_template \
                .replace("{call_type_name}", call_type_name) \
                .replace("{call_type_description}", call_type_description) \
                .replace("{parameters_block}", parameters_block) \
                .replace("{transcript}", transcript[:12000])

        # 7. Run AI
        agent = await get_agent_for_purpose("categorization")
        if not agent:
            raise HTTPException(status_code=503, detail="Categorization agent not configured.")

        from langchain_openai import ChatOpenAI
        from langchain_core.messages import HumanMessage
        import os

        llm = ChatOpenAI(
            model=agent["model"],
            api_key=agent["api_key"],
            base_url=os.getenv("OPENROUTER_BASE_URL"),
            temperature=0,
            max_retries=0,  # Disable SDK internal retries — our invoke_llm_with_retry honors Retry-After
        )

        trace_id = str(uuid_lib.uuid4())
        start = time.time()
        try:
            # FIX Bug-4: use invoke_llm_with_retry instead of raw llm.ainvoke so that
            # transient 429/503 errors from OpenRouter are retried with exponential
            # backoff instead of immediately raising an HTTPException 500 to the UI.
            from src.agents.utils import invoke_llm_with_retry
            response = await asyncio.wait_for(
                invoke_llm_with_retry(llm, [HumanMessage(content=full_prompt)], max_attempts=3, initial_backoff=30.0),
                timeout=300,  # 5 mins: 3 retries × ~32s Retry-After wait + model inference time
            )
            latency = int((time.time() - start) * 1000)

            match = re.search(r'\{.*\}', response.content, re.DOTALL)
            analysis_result = json.loads(match.group()) if match else {}

            usage = getattr(response, "usage_metadata", {})
            await log_ai_interaction(
                trace_id=trace_id, project_id=project_id,
                agent_name=agent["name"], model=agent["model"],
                purpose="transcript_analysis",
                input_text=full_prompt, output_text=response.content,
                raw_response=response,
                prompt_tokens=usage.get("input_tokens", 0),
                completion_tokens=usage.get("output_tokens", 0),
                latency_ms=latency, status="success"
            )
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"AI analysis failed: {str(e)}")

        # 8. Save result
        async with pool.acquire() as conn:
            # Delete previous analysis for this document
            await conn.execute(
                "DELETE FROM transcript_analysis WHERE document_id = $1::uuid", document_id
            )
            row = await conn.fetchrow("""
                INSERT INTO transcript_analysis
                    (document_id, project_id, call_type_id, analysis_result, raw_prompt, model_used, trace_id)
                VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7::uuid)
                RETURNING *
            """, document_id, project_id,
                call_type_id if call_type_id else None,
                json.dumps(analysis_result), full_prompt, agent["model"], trace_id)

            # Also link call_type_id and overall_rating on the document itself
            rating = analysis_result.get("overall_rating")
            await conn.execute("""
                UPDATE documents 
                SET call_type_id = $1::uuid,
                    overall_rating = $2
                WHERE id = $3::uuid
            """, call_type_id if call_type_id else None, rating, document_id)

        return dict(row) | {"analysis_result": analysis_result, "call_type_name": call_type_name}
