import re
import json
import logging
from typing import List, Dict, Any, Optional
from fastapi import HTTPException, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession
from src.database.db import insert_record, get_records, get_record_by_id, delete_record, get_pool, upload_to_storage
from src.database.models import Project

logger = logging.getLogger("projects_service")

def to_dict(instance):
    if instance is None:
        return None
    return {c.name: getattr(instance, c.name) for c in instance.__table__.columns}


class ProjectService:
    @staticmethod
    async def create_project(db: AsyncSession, project_data: Dict[str, Any]) -> Dict[str, Any]:
        import uuid
        c_id = uuid.UUID(project_data["client_id"]) if isinstance(project_data["client_id"], str) else project_data["client_id"]
        pm_id = uuid.UUID(project_data["pricing_model_id"]) if project_data.get("pricing_model_id") else None

        from datetime import date
        def parse_date(d):
            if isinstance(d, str):
                return datetime.fromisoformat(d.split('T')[0]).date()
            return d

        proj = Project(
            client_id=c_id,
            name=project_data["name"],
            pricing_model_id=pm_id,
            description=project_data.get("description"),
            status='active',
            start_date=parse_date(project_data.get("start_date")),
            end_date=parse_date(project_data.get("end_date"))
        )
        db.add(proj)
        await db.commit()
        await db.refresh(proj)
        return to_dict(proj)

    @staticmethod
    async def list_all_projects(db: AsyncSession) -> List[Dict[str, Any]]:
        from sqlalchemy.future import select
        from src.database.models import Client, PricingModel

        stmt = (
            select(
                Project,
                Client.name.label("client_name"),
                PricingModel.name.label("pricing_model_name")
            )
            .outerjoin(Client, Project.client_id == Client.id)
            .outerjoin(PricingModel, Project.pricing_model_id == PricingModel.id)
            .order_by(Project.created_at.desc())
        )
        result = await db.execute(stmt)
        rows = result.all()

        output = []
        for project, client_name, pricing_model_name in rows:
            d = to_dict(project)
            d["client_name"] = client_name
            d["pricing_model_name"] = pricing_model_name
            output.append(d)
        return output

    @staticmethod
    async def list_client_projects(db: AsyncSession, client_id: str) -> List[Dict[str, Any]]:
        from sqlalchemy.future import select
        from src.database.models import PricingModel
        import uuid

        c_id = uuid.UUID(client_id) if isinstance(client_id, str) else client_id
        stmt = (
            select(
                Project,
                PricingModel.name.label("pricing_model_name")
            )
            .outerjoin(PricingModel, Project.pricing_model_id == PricingModel.id)
            .filter(Project.client_id == c_id)
            .order_by(Project.created_at.desc())
        )
        result = await db.execute(stmt)
        rows = result.all()

        output = []
        for project, pricing_model_name in rows:
            d = to_dict(project)
            d["pricing_model_name"] = pricing_model_name
            output.append(d)
        return output

    @staticmethod
    async def get_project(db: AsyncSession, project_id: str) -> Dict[str, Any]:
        from sqlalchemy.future import select
        from src.database.models import Client, PricingModel
        import uuid

        p_id = uuid.UUID(project_id) if isinstance(project_id, str) else project_id
        stmt = (
            select(
                Project,
                Client.name.label("client_name"),
                Client.email.label("client_email"),
                Client.phone.label("client_phone"),
                Client.address.label("client_address"),
                PricingModel.name.label("pricing_model_name")
            )
            .outerjoin(Client, Project.client_id == Client.id)
            .outerjoin(PricingModel, Project.pricing_model_id == PricingModel.id)
            .filter(Project.id == p_id)
        )
        result = await db.execute(stmt)
        row = result.first()
        if not row:
            raise HTTPException(status_code=404, detail="Project not found")

        project, c_name, c_email, c_phone, c_address, pm_name = row
        d = to_dict(project)
        d["client_name"] = c_name
        d["client_email"] = c_email
        d["client_phone"] = c_phone
        d["client_address"] = c_address
        d["pricing_model_name"] = pm_name
        return d

    @staticmethod
    async def update_project(db: AsyncSession, project_id: str, data: dict) -> Dict[str, Any]:
        from sqlalchemy.future import select
        import uuid

        p_id = uuid.UUID(project_id) if isinstance(project_id, str) else project_id
        result = await db.execute(select(Project).filter(Project.id == p_id))
        project = result.scalars().first()
        if not project:
            raise HTTPException(status_code=404, detail="Project not found")

        fields = {k: v for k, v in data.items() if v is not None}
        if not fields:
            raise HTTPException(status_code=400, detail="No fields to update")

        from datetime import date
        def parse_date(d):
            if isinstance(d, str):
                return datetime.fromisoformat(d.split('T')[0]).date()
            return d

        for k, v in fields.items():
            if hasattr(project, k):
                if k in ("start_date", "end_date"):
                    setattr(project, k, parse_date(v))
                else:
                    setattr(project, k, v)

        project.updated_at = datetime.utcnow()
        await db.commit()
        await db.refresh(project)
        return to_dict(project)

    @staticmethod
    async def delete_project(db: AsyncSession, project_id: str):
        from sqlalchemy.future import select
        import uuid
        from src.database.db import delete_physical_storage
        
        await delete_physical_storage(project_id=project_id)

        p_id = uuid.UUID(project_id) if isinstance(project_id, str) else project_id
        result = await db.execute(select(Project).filter(Project.id == p_id))
        project = result.scalars().first()
        if not project:
            raise HTTPException(status_code=404, detail="Project not found")

        await db.delete(project)
        await db.commit()
        return {"status": "success"}

    @staticmethod
    async def upload_document_for_project(db: AsyncSession, project_id: str, document_type: str, file: UploadFile) -> Dict[str, Any]:
        pool = await get_pool()

        # Resolve project + client info
        async with pool.acquire() as conn:
            proj = await conn.fetchrow(
                "SELECT p.name as p_name, c.name as c_name, c.id as c_id FROM projects p JOIN clients c ON p.client_id = c.id WHERE p.id = $1",
                project_id
            )
        if not proj:
            raise HTTPException(status_code=404, detail="Project not found")

        client_id = str(proj["c_id"])
        project_name = proj["p_name"].replace(" ", "_")
        client_name = proj["c_name"].replace(" ", "_")

        file_content = await file.read()

        # Upload file to storage
        storage_res = await upload_to_storage(
            "documents", file.filename, file_content,
            client_id=client_id,
            client_name=client_name,
            project_id=project_id,
            project_name=project_name,
        )

        from src.database.db import _storage_root
        from pathlib import Path as _Path
        _storage_root_val = _storage_root()
        _full = _Path(storage_res["path"]).resolve()
        try:
            actual_storage_path = _full.relative_to(_storage_root_val).as_posix()
        except ValueError:
            _p = str(_full).replace("\\", "/")
            if "/documents/" in _p:
                actual_storage_path = _p[_p.find("/documents/") + 1:]
            else:
                actual_storage_path = _full.name

        # Insert document record with the provided document_type as category
        data = await insert_record("documents", {
            "client_id": client_id,
            "project_id": project_id,
            "name": file.filename,
            "file_type": file.content_type or "unknown",
            "storage_path": actual_storage_path,
            "category": document_type,
        })
        document_id = str(data["id"])

        # ─── PHASE 1: Text Extraction ─────────────────────────────────────────────
        text_content = None
        fname_lower = file.filename.lower()
        try:
            if fname_lower.endswith('.txt') or fname_lower.endswith('.md') or fname_lower.endswith('.sql') or 'text/plain' in (file.content_type or ''):
                text_content = file_content.decode('utf-8', errors='ignore')
            elif fname_lower.endswith('.pdf') or 'pdf' in (file.content_type or ''):
                import io
                import PyPDF2
                reader = PyPDF2.PdfReader(io.BytesIO(file_content))
                pages = []
                for page in reader.pages:
                    extracted = page.extract_text()
                    if extracted:
                        pages.append(extracted)
                text_content = "\n\n".join(pages) if pages else None
            elif fname_lower.endswith('.docx') or 'word' in (file.content_type or ''):
                import io
                from docx import Document as DocxDocument
                doc = DocxDocument(io.BytesIO(file_content))
                paragraphs = [p.text for p in doc.paragraphs if p.text.strip()]
                text_content = "\n\n".join(paragraphs) if paragraphs else None
        except Exception as extract_err:
            logger.warning(f"Text extraction failed for {file.filename}: {extract_err}")
            text_content = None

        # ─── PHASE 2: RAG Indexing (non-critical — never blocks the generate job) ──
        # Indexing failures are fully isolated here. Even if the entire indexing
        # block raises, the generate_artifact job MUST still be enqueued below.
        if text_content:
            import asyncio as _asyncio
            try:
                from src.agents.utils import (
                    parse_markdown_to_nodes, summarize_and_tag_node,
                    get_agent_for_purpose, regenerate_document_for_indexing,
                )
                import uuid

                upload_trace_id = str(uuid.uuid4())

                _base_slug = re.sub(r'[^a-zA-Z0-9]', '_', file.filename.split('.')[0].lower())[:20]
                _doc_suffix = document_id.replace('-', '')[:8]
                safe_filename = f"{_base_slug}_{_doc_suffix}"

                indexing_agent = None
                try:
                    indexing_agent = await get_agent_for_purpose("indexing")
                except Exception as _agent_fetch_err:
                    logger.warning(f"No indexing agent configured — nodes will use heading fallback. ({_agent_fetch_err})")

                regen_agent = indexing_agent
                try:
                    async with pool.acquire() as conn:
                        tmpl_row = await conn.fetchrow(
                            "SELECT agent_id FROM document_templates WHERE name ILIKE $1 AND agent_id IS NOT NULL LIMIT 1",
                            document_type
                        )
                    if tmpl_row and tmpl_row['agent_id']:
                        from src.database.db import get_record_by_id as _get_by_id
                        _agent_row = await _get_by_id("ai_agents", str(tmpl_row['agent_id']))
                        if _agent_row and _agent_row.get('api_key'):
                            regen_agent = dict(_agent_row)
                            logger.info(f"Using template agent '{regen_agent.get('name')}' for '{document_type}' restructuring.")
                except Exception as _agent_err:
                    logger.warning(f"Template agent lookup failed (using indexing agent): {_agent_err}")

                structured_text = ""
                if regen_agent and regen_agent.get("api_key"):
                    structured_text = await regenerate_document_for_indexing(
                        text_content, document_type, regen_agent,
                        project_id=project_id, trace_id=upload_trace_id
                    )

                parse_input = structured_text if structured_text else text_content
                nodes = parse_markdown_to_nodes(parse_input, project_id)

                logger.info(f"Parsed {len(nodes)} node(s) from {'restructured' if structured_text else 'raw'} content for '{file.filename}'")

                root_label = f"p_{project_id.replace('-', '_')}"
                for node in nodes:
                    original_path = node['path'].split('.', 1)[1] if '.' in node['path'] else 'root'
                    node['path'] = f"{root_label}.sources.{safe_filename}.{original_path}"

                if not nodes:
                    flat_path = f"{root_label}.sources.{safe_filename}.content"
                    nodes = [{
                        "path": flat_path,
                        "level": 1,
                        "heading": file.filename,
                        "content": text_content[:12000],
                    }]
                    logger.warning(f"No markdown headings found in '{file.filename}' — using flat fallback node.")

                if indexing_agent and indexing_agent.get("api_key"):
                    from langchain_openai import ChatOpenAI
                    import os as _os

                    _model_name = (indexing_agent.get('model') or '').lower()
                    if 'mistral' in _model_name:
                        _llm_timeout, _semaphore_n, _init_backoff = 40, 2, 8.0
                    elif 'gemini' in _model_name:
                        _llm_timeout, _semaphore_n, _init_backoff = 150, 3, 30.0
                    else:
                        _llm_timeout, _semaphore_n, _init_backoff = 60, 5, 10.0

                    _llm = ChatOpenAI(
                        model=indexing_agent['model'],
                        openai_api_key=indexing_agent['api_key'],
                        openai_api_base=_os.getenv("OPENROUTER_BASE_URL"),
                        temperature=0.1,
                        max_retries=0,
                        timeout=_llm_timeout,
                    )
                    _sem = _asyncio.Semaphore(_semaphore_n)
                    _cb = {"consecutive": 0, "tripped": False}

                    def _is_truncated(_s: str) -> bool:
                        return any(p in _s for p in ['"summary"', '"tags"', "\r\n  \"", "\\r\\n"])

                    async def _sem_summarize(n, _node_idx: int):
                        if _cb["tripped"]:
                            return n.get('heading', ''), [n.get('heading', '').strip()]
                        try:
                            async with _sem:
                                if _cb["tripped"]:
                                    return n.get('heading', ''), [n.get('heading', '').strip()]
                                result = await _asyncio.wait_for(
                                    summarize_and_tag_node(
                                        n, indexing_agent, llm=_llm,
                                        project_id=project_id,
                                        trace_id=f"{upload_trace_id}_{_node_idx:03d}",
                                        init_backoff=_init_backoff,
                                    ),
                                    timeout=_llm_timeout * 4,
                                )
                            _cb["consecutive"] = 0
                            return result
                        except _asyncio.TimeoutError:
                            _cb["consecutive"] += 1
                            if _cb["consecutive"] == 3:
                                _cb["tripped"] = True
                            return n.get('heading', ''), [n.get('heading', '').strip()]
                        except Exception as _e:
                            _err_preview = str(_e)[:120].replace('\r', '\\r').replace('\n', '\\n')
                            logger.warning(f"Node summarize error ({n.get('heading', '')}): {_err_preview!r}")
                            if _is_truncated(str(_e)):
                                _cb["consecutive"] += 1
                                if _cb["consecutive"] == 3:
                                    _cb["tripped"] = True
                            else:
                                _cb["consecutive"] = 0
                            return n.get('heading', ''), [n.get('heading', '').strip()]

                    results = await _asyncio.gather(*[_sem_summarize(n, i) for i, n in enumerate(nodes)])
                else:
                    results = [(n.get('heading', ''), [n.get('heading', '').strip()]) for n in nodes]

                async with pool.acquire() as conn:
                    async with conn.transaction():
                        for node, (summary, tags) in zip(nodes, results):
                            if not isinstance(tags, list) or not tags:
                                tags = [node.get('heading', '').strip()]
                            if not isinstance(summary, str) or not summary:
                                summary = node.get('heading', '')
                            await conn.execute("""
                                INSERT INTO document_nodes
                                    (document_id, project_id, path, level, heading, content,
                                     summary, feature_tags, document_type)
                                VALUES ($1, $2, $3::ltree, $4, $5, $6, $7, $8, $9)
                            """,
                                data["id"], project_id,
                                node['path'], node['level'], node['heading'], node['content'],
                                summary, json.dumps(tags), document_type,
                            )

                logger.info(f"Indexed {len(nodes)} nodes from '{file.filename}' (type: {document_type})")

                try:
                    from src.utils.job_queue import enqueue_job
                    await enqueue_job(
                        "embed_document_nodes",
                        {"document_id": document_id, "project_id": project_id},
                        max_attempts=3,
                    )
                    logger.info(f"Enqueued embed_document_nodes job for document_id={document_id}")
                except Exception as _embed_job_err:
                    logger.warning(f"Failed to enqueue embed_document_nodes job: {_embed_job_err}")

            except Exception as index_err:
                # Indexing failure is non-critical — log it but ALWAYS continue to the
                # generate_artifact enqueue below. This is the key fix: previously the
                # enqueue was inside this try block, so any indexing failure silently
                # prevented the artifact from ever being generated.
                logger.warning(
                    f"[UPLOAD] Non-critical indexing failure for '{file.filename}' — "
                    f"continuing to artifact generation. Error: {index_err}",
                    exc_info=True
                )

        # ─── PHASE 3: Enqueue artifact generation ─────────────────────────────────
        #
        # ROOT CAUSE OF THE BUG (this conversation):
        #   The generate_artifact enqueue was INSIDE the `if text_content: try:` block.
        #   Any exception during indexing (Mistral failures, DB issues, path errors)
        #   was caught by `except index_err` and the function returned `data` immediately
        #   WITHOUT ever enqueuing the generate_artifact job. The BRD was never generated,
        #   so generated_artifacts had no row → Project Details showed nothing, and
        #   the frontend poll looped forever against an empty artifacts list.
        #
        # FIX:
        #   Move the generate_artifact enqueue to its OWN top-level try/except block
        #   AFTER the indexing block. It runs unconditionally regardless of whether
        #   indexing succeeded, partially failed, or was skipped (no text_content).
        #   The generation pipeline retrieves its own context via the RAG router —
        #   even if some nodes are missing, the zero-shot route still produces a BRD.
        #
        # ADDITIONAL FIX (premature-success + continuous-polling bugs):
        #   We now capture and return the job_id so the frontend can poll
        #   GET /api/jobs/{job_id} (a cheap single-row lookup) instead of the
        #   expensive /api/artifacts/project/{id} multi-join query.  This lets the
        #   frontend know EXACTLY when the job is done (status=completed/failed)
        #   rather than guessing via a 120-second hard timeout that fires onSuccess
        #   prematurely.
        # ──────────────────────────────────────────────────────────────────────────
        _generation_job_id = None
        try:
            from src.utils.job_queue import enqueue_job as _enqueue_gen_job

            async with pool.acquire() as _tmpl_conn:
                _tmpl_exists = await _tmpl_conn.fetchval(
                    "SELECT 1 FROM document_templates WHERE name ILIKE $1 LIMIT 1",
                    document_type
                )

            if _tmpl_exists:
                _generation_job_id = await _enqueue_gen_job(
                    "generate_artifact",
                    {
                        "document_type": document_type,
                        "client_id":     client_id,
                        "project_id":    project_id,
                        "manual_notes": (
                            f"This document was uploaded by the user as an existing "
                            f"{document_type} for this project. Regenerate it in the "
                            f"standard {document_type} format using the uploaded content "
                            f"as the primary source of truth. Preserve all sections, "
                            f"requirements, and details from the source document."
                        ),
                        "force_scratch": False,
                        "is_validation_regeneration": False,
                    },
                    max_attempts=3,
                )
                logger.info(
                    f"[EXISTING PROJECT UPLOAD] Enqueued generate_artifact job {_generation_job_id} — "
                    f"document_type='{document_type}', project_id={project_id}."
                )
            else:
                logger.info(
                    f"[EXISTING PROJECT UPLOAD] No document_template found for '{document_type}' "
                    f"— source document indexed for RAG only, no artifact generation."
                )
        except Exception as _gen_job_err:
            logger.warning(
                f"[EXISTING PROJECT UPLOAD] Failed to enqueue generate_artifact job "
                f"for document_type='{document_type}': {_gen_job_err}"
            )

        return {**data, "generation_job_id": _generation_job_id}

    @staticmethod
    async def get_project_documents(db: AsyncSession, project_id: str) -> List[Dict[str, Any]]:
        from sqlalchemy.future import select
        from src.database.models import Document, CallType
        import uuid
        
        p_id = uuid.UUID(project_id) if isinstance(project_id, str) else project_id
        stmt = (
            select(
                Document,
                CallType.name.label("call_type_name"),
                CallType.color.label("call_type_color"),
                CallType.icon.label("call_type_icon")
            )
            .outerjoin(CallType, Document.call_type_id == CallType.id)
            .filter(Document.project_id == p_id)
            .order_by(Document.created_at.desc())
        )
        result = await db.execute(stmt)
        rows = result.all()
        
        output = []
        for document, call_type_name, call_type_color, call_type_icon in rows:
            d = to_dict(document)
            d["call_type_name"] = call_type_name
            d["call_type_color"] = call_type_color
            d["call_type_icon"] = call_type_icon
            output.append(d)
        return output
