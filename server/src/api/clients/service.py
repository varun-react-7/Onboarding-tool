import re
import json
import logging
from datetime import datetime
from typing import List, Optional, Dict, Any
from fastapi import HTTPException, UploadFile, BackgroundTasks
from sqlalchemy.ext.asyncio import AsyncSession
from src.database.db import insert_record, get_records, upload_to_storage, get_record_by_id, delete_record, get_pool
from src.database.models import Client, Document, GeneratedArtifact

logger = logging.getLogger("onboarding_clients_service")

def to_dict(instance):
    if instance is None:
        return None
    return {c.name: getattr(instance, c.name) for c in instance.__table__.columns}


async def process_transcript_in_background(
    document_id: str,
    project_id: str,
    file_content: bytes,
    filename: str,
    content_type: str,
):
    try:
        import re
        import json
        import uuid
        import asyncio as _outer_asyncio
        from src.database.db import get_pool
        from src.agents.utils import parse_markdown_to_nodes, summarize_and_tag_node, get_agent_for_purpose, categorize_transcript

        pool = await get_pool()
        text_content = file_content.decode('utf-8', errors='ignore')
        upload_trace_id = str(uuid.uuid4())
        category = "General"

        # 1. Run Transcript Categorization (Isolated)
        try:
            cat_result = await _outer_asyncio.wait_for(
                categorize_transcript(text_content, project_id=project_id, trace_id=upload_trace_id),
                timeout=60,
            )
            category = cat_result.get("category", "General")
            
            # Match the category name to a call_type record
            call_type_id = None
            async with pool.acquire() as conn:
                ct_row = await conn.fetchrow(
                    "SELECT id FROM call_types WHERE name ILIKE $1 AND is_active = true LIMIT 1",
                    category
                )
                if ct_row:
                    call_type_id = str(ct_row["id"])

            # Update document with category + call_type_id
            async with pool.acquire() as conn:
                await conn.execute(
                    "UPDATE documents SET category = $1, call_type_id = $2 WHERE id = $3",
                    category,
                    call_type_id if call_type_id else None,
                    document_id
                )
            logger.info(f"SUCCESS: Categorized as '{category}' (call_type_id={call_type_id})")
        except Exception as cat_err:
            logger.warning(f"Non-critical categorization failure: {cat_err}")
            category = "General"
            async with pool.acquire() as conn:
                await conn.execute(
                    "UPDATE documents SET category = $1 WHERE id = $2",
                    category, document_id
                )

        # 2. Run Hierarchical Indexing (Isolated)
        try:
            import asyncio as _asyncio
            safe_filename = re.sub(r'[^a-zA-Z0-9]', '_', filename.split('.')[0].lower())[:20]
            nodes = parse_markdown_to_nodes(text_content, project_id)

            root_label = f"p_{project_id.replace('-', '_')}"
            for node in nodes:
                original_path = node['path'].split('.', 1)[1] if '.' in node['path'] else 'root'
                node['path'] = f"{root_label}.sources.{safe_filename}.{original_path}"

            indexing_agent = await get_agent_for_purpose("indexing")

            if indexing_agent and indexing_agent.get("api_key"):
                from langchain_openai import ChatOpenAI
                import os as _os

                _model_name = (indexing_agent.get('model') or '').lower()
                if 'mistral' in _model_name:
                    _llm_timeout  = 40
                    _semaphore_n  = 1
                    _init_backoff = 15.0
                elif 'gemini' in _model_name:
                    _llm_timeout  = 150
                    _semaphore_n  = 3
                    _init_backoff = 30.0
                elif 'gpt-4o-mini' in _model_name or 'gpt-4o' in _model_name:
                    _llm_timeout  = 60
                    _semaphore_n  = 2
                    _init_backoff = 12.0
                else:
                    _llm_timeout  = 60
                    _semaphore_n  = 3
                    _init_backoff = 10.0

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
                            _node_trace = f"{upload_trace_id}_{_node_idx:03d}"
                            result = await _asyncio.wait_for(
                                summarize_and_tag_node(
                                    n, indexing_agent, llm=_llm,
                                    project_id=project_id,
                                    trace_id=_node_trace,
                                    init_backoff=_init_backoff,
                                ),
                                timeout=_llm_timeout * 4,
                            )
                        _cb["consecutive"] = 0
                        return result
                    except _asyncio.TimeoutError:
                        logger.warning(
                            f"Node summarize timeout ({n.get('heading', '')}): "
                            f"LLM did not respond within {_llm_timeout * 4}s. Using heading fallback."
                        )
                        _cb["consecutive"] += 1
                        if _cb["consecutive"] == 3:
                            logger.warning(
                                f"[CircuitBreaker] 3 consecutive timeouts — skipping LLM for remaining nodes."
                            )
                            _cb["tripped"] = True
                        return n.get('heading', ''), [n.get('heading', '').strip()]
                    except Exception as _e:
                        _err_preview = str(_e)[:120].replace('\r', '\\r').replace('\n', '\\n')
                        logger.warning(
                            f"Node summarize error ({n.get('heading', '')}): {_err_preview!r}"
                        )
                        if _is_truncated(str(_e)):
                            _cb["consecutive"] += 1
                            if _cb["consecutive"] == 3:
                                logger.warning(
                                    f"[CircuitBreaker] 3 consecutive truncated-body errors — "
                                    f"model is broken. Skipping LLM for remaining nodes."
                                )
                                _cb["tripped"] = True
                        else:
                            _cb["consecutive"] = 0
                        return n.get('heading', ''), [n.get('heading', '').strip()]

                results = await _asyncio.gather(*[_sem_summarize(n, i) for i, n in enumerate(nodes)])
            else:
                results = [("", []) for _ in nodes]

            # Single transactional batch insert — all nodes or none
            async with pool.acquire() as conn:
                async with conn.transaction():
                    for node, (summary, tags) in zip(nodes, results):
                        await conn.execute("""
                            INSERT INTO document_nodes
                                (document_id, project_id, path, level, heading, content, summary, feature_tags)
                            VALUES ($1, $2, $3::ltree, $4, $5, $6, $7, $8)
                        """,
                            document_id, project_id,
                            node['path'], node['level'], node['heading'], node['content'],
                            summary, json.dumps(tags),
                        )

            logger.info(f"SUCCESS: Indexed {len(nodes)} nodes from '{filename}'")
        except Exception as index_inner_err:
            logger.warning(f"Non-critical indexing failure: {index_inner_err}", exc_info=True)

        # 3. Run AI Transcript Analysis using Call Type Parameters (Isolated, non-blocking)
        try:
            is_manual_notes = filename.startswith('manual_notes_')
            is_regular_transcript = not is_manual_notes

            async with pool.acquire() as conn:
                flag_row = await conn.fetchrow(
                    "SELECT is_enabled FROM feature_flags WHERE key = 'call_types'"
                )
            call_types_enabled = flag_row["is_enabled"] if flag_row else False

            if call_types_enabled or is_manual_notes or is_regular_transcript:
                from src.api.call_types.service import CallTypeService
                await CallTypeService.run_transcript_analysis(document_id, project_id)
                logger.info(f"SUCCESS: AI transcript analysis complete for document {document_id}")
        except Exception as analysis_err:
            logger.warning(f"Non-critical transcript analysis failure: {analysis_err}", exc_info=True)

    except Exception as outer_err:
        logger.warning(f"Warning: Processing block failed: {outer_err}")


class ClientService:
    @staticmethod
    async def create_client(db: AsyncSession, data: dict) -> Dict[str, Any]:
        client = Client(
            name=data.get("name") or "Unnamed Client",
            email=data["email"],
            phone=data["phone"],
            address=data.get("address"),
            company_website=data.get("company_website"),
            industry=data.get("industry"),
            company_size=data.get("company_size"),
            country=data.get("country"),
        )
        db.add(client)
        await db.commit()
        await db.refresh(client)
        return to_dict(client)

    @staticmethod
    async def update_client(db: AsyncSession, client_id: str, data: dict) -> Dict[str, Any]:
        from sqlalchemy.future import select
        import uuid
        
        uid = uuid.UUID(client_id) if isinstance(client_id, str) else client_id
        result = await db.execute(select(Client).filter(Client.id == uid))
        client = result.scalars().first()
        if not client:
            raise HTTPException(status_code=404, detail="Client not found")

        fields = {k: v for k, v in data.items() if v is not None}
        if not fields:
            raise HTTPException(status_code=400, detail="No fields to update")

        for k, v in fields.items():
            if hasattr(client, k):
                setattr(client, k, v)

        client.updated_at = datetime.utcnow()
        await db.commit()
        await db.refresh(client)
        return to_dict(client)

    @staticmethod
    async def get_client(db: AsyncSession, client_id: str) -> Dict[str, Any]:
        from sqlalchemy.future import select
        import uuid
        
        uid = uuid.UUID(client_id) if isinstance(client_id, str) else client_id
        result = await db.execute(select(Client).filter(Client.id == uid))
        client = result.scalars().first()
        if not client:
            raise HTTPException(status_code=404, detail="Client not found")
        return to_dict(client)

    @staticmethod
    async def list_clients(db: AsyncSession) -> List[Dict[str, Any]]:
        from sqlalchemy.future import select
        result = await db.execute(select(Client).order_by(Client.created_at.desc()))
        clients = result.scalars().all()
        return [to_dict(c) for c in clients]

    @staticmethod
    async def delete_client(db: AsyncSession, client_id: str):
        from sqlalchemy.future import select
        import uuid
        from src.database.db import delete_physical_storage
        
        await delete_physical_storage(client_id=client_id)
        
        uid = uuid.UUID(client_id) if isinstance(client_id, str) else client_id
        result = await db.execute(select(Client).filter(Client.id == uid))
        client = result.scalars().first()
        if not client:
            raise HTTPException(status_code=404, detail="Client not found")

        await db.delete(client)
        await db.commit()
        return {"status": "success"}

    @staticmethod
    async def add_document(db: AsyncSession, client_id: str, doc_data: Dict[str, Any]) -> Dict[str, Any]:
        import uuid
        c_id = uuid.UUID(client_id) if isinstance(client_id, str) else client_id
        doc = Document(
            client_id=c_id,
            name=doc_data["name"],
            file_type=doc_data["file_type"],
            storage_path=doc_data["storage_path"]
        )
        db.add(doc)
        await db.commit()
        await db.refresh(doc)
        return to_dict(doc)

    @staticmethod
    async def upload_file(db: AsyncSession, client_id: str, project_id: Optional[str], file: UploadFile, background_tasks: Optional[BackgroundTasks] = None) -> Dict[str, Any]:
        # Fetch client info
        client_info = await get_record_by_id("clients", client_id)
        client_name = client_info.get("name", "Unknown_Client").replace(" ", "_") if client_info else "Unknown_Client"
        
        # Fetch project info and update names if needed
        project_name = None
        pool = await get_pool()
        async with pool.acquire() as conn:
            if project_id:
                proj = await conn.fetchrow("SELECT p.name as p_name, c.name as c_name, c.id as c_id FROM projects p JOIN clients c ON p.client_id = c.id WHERE p.id = $1", project_id)
                if proj:
                    project_name = proj['p_name'].replace(" ", "_")
                    client_name = proj['c_name'].replace(" ", "_")
                    client_id = str(proj['c_id'])

        file_content = await file.read()
        timestamp = datetime.now().strftime("%Y%m%d%H%M%S")
        extension = file.filename.split('.')[-1] if '.' in file.filename else ''
        
        storage_res = await upload_to_storage("documents", file.filename, file_content, 
                               client_id=client_id, 
                               client_name=client_name,
                               project_id=project_id,
                               project_name=project_name)
        
        # FIX: use the actual relative path returned by upload_to_storage so that
        # resolve_storage_path() can find the file during transcript analysis.
        # The old code saved a fake 'upload+{client_id}+{timestamp}.ext' string
        # which never pointed to a real file, causing analysis to get empty transcript.
        from src.database.db import _storage_root
        from pathlib import Path as _Path
        _storage_root_val = _storage_root()
        _full = _Path(storage_res["path"]).resolve()
        try:
            actual_storage_path = _full.relative_to(_storage_root_val).as_posix()
        except ValueError:
            # fallback: strip to artifacts/... or documents/...
            _p = str(_full).replace("\\", "/")
            if "/documents/" in _p:
                actual_storage_path = _p[_p.find("/documents/") + 1:]
            else:
                actual_storage_path = _full.name
        
        data = await insert_record("documents", {
            "client_id": client_id,
            "project_id": project_id,
            "name": file.filename,
            "file_type": file.content_type or "unknown",
            "storage_path": actual_storage_path
        })

        # CATEGORIZATION, HIERARCHICAL INDEXING & AI ANALYSIS
        if project_id and (file.filename.endswith('.txt') or file.filename.endswith('.md') or 'text' in (file.content_type or '')):
            if background_tasks:
                background_tasks.add_task(
                    process_transcript_in_background,
                    str(data["id"]),
                    project_id,
                    file_content,
                    file.filename,
                    file.content_type or "unknown"
                )
                logger.info(f"Enqueued transcript processing in background for document {data['id']}")
            else:
                # Fallback to inline synchronous execution if no background task manager is present
                await process_transcript_in_background(
                    str(data["id"]),
                    project_id,
                    file_content,
                    file.filename,
                    file.content_type or "unknown"
                )

        return data

    @staticmethod
    async def generate_artifact(db: AsyncSession, client_id: str, artifact_type: str) -> Dict[str, Any]:
        import uuid
        c_id = uuid.UUID(client_id) if isinstance(client_id, str) else client_id
        content = f"Generated {artifact_type} content for client {client_id}"
        
        artifact = GeneratedArtifact(
            client_id=c_id,
            artifact_type=artifact_type,
            content=content,
            status="done"
        )
        db.add(artifact)
        await db.commit()
        await db.refresh(artifact)
        return to_dict(artifact)
