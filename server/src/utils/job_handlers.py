import logging
from types import SimpleNamespace
from src.utils.job_queue import register_handler
import asyncio

logger = logging.getLogger("onboarding_job_handlers")

async def handle_generate_artifact(payload: dict) -> dict:
    """
    Handler for generating a document/artifact.
    Delegates to the existing LangGraph generation_graph pipeline via ArtifactService.
    """
    from src.api.artifacts.service import ArtifactService
    
    logger.info(f"Background Job Handler: Generating artifact '{payload.get('document_type')}' for project '{payload.get('project_id')}'")
    
    # Wrap payload keys in a simple namespace to mimic the Pydantic model (GenerateRequest) expected by the service
    request_data = SimpleNamespace(
        document_type=payload.get("document_type"),
        client_id=payload.get("client_id"),
        project_id=payload.get("project_id"),
        manual_notes=payload.get("manual_notes"),
        force_scratch=payload.get("force_scratch", False),
        is_validation_regeneration=payload.get("is_validation_regeneration", False)
    )
    
    user = payload.get("user")
    
    # Run the generation graph with timeout protection (18 min timeout to leave buffer before job executor timeout)
    try:
        result = await asyncio.wait_for(
            ArtifactService.generate_artifact(request_data, user),
            timeout=1080  # 18 minutes
        )
    except asyncio.TimeoutError:
        raise Exception("Artifact generation exceeded 18-minute timeout. The LLM pipeline may be stuck or overloaded.")
    
    return {
        "status": "success",
        "artifact_id": result.get("artifact_id"),
        "content": result.get("content"),
        "storage_path": result.get("storage_path")
    }

async def handle_run_validation_audit(payload: dict) -> dict:
    """
    Handler for running a project validation audit.
    Delegates to the existing validation pipeline via ValidationService.
    """
    from src.api.validation.service import ValidationService
    
    project_id = payload.get("project_id")
    logger.info(f"Background Job Handler: Running validation audit for project '{project_id}'")
    
    # Run the validation audit with timeout protection (18 min timeout)
    try:
        result = await asyncio.wait_for(
            ValidationService.run_project_audit(project_id),
            timeout=1080  # 18 minutes
        )
    except asyncio.TimeoutError:
        raise Exception("Validation audit exceeded 18-minute timeout. The validation pipeline may be stuck or overloaded.")
    
    return {
        "status": "success",
        "results": result
    }

async def handle_embed_document_nodes(payload: dict) -> dict:
    """
    Handler for the 'embed_document_nodes' background job.

    Fetches all document_nodes that belong to the given document_id and have no
    embedding yet, then generates vector embeddings in batches and writes them back
    to document_nodes.embedding (pgvector vector(1536)).

    This is the final step of Option B Hybrid RAG: after upload_document_for_project()
    inserts nodes (trigram + ltree searchable), this job makes them also discoverable
    via pgvector cosine similarity search in retrieval.py STEP 6.5a.

    Payload keys:
        document_id (str): UUID of the document whose nodes need embedding.
        project_id  (str): UUID of the project (used for logging / observability).
    """
    from src.database.db import get_pool
    from src.agents.utils import get_embeddings

    document_id = payload.get("document_id")
    project_id  = payload.get("project_id")

    if not document_id:
        raise ValueError("embed_document_nodes: payload missing 'document_id'")

    logger.info(
        f"[embed_document_nodes] Starting embedding for "
        f"document_id={document_id}, project_id={project_id}"
    )

    pool = await get_pool()

    # 1. Fetch all nodes for this document that still need an embedding.
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            """
            SELECT id, heading, content
            FROM document_nodes
            WHERE document_id = $1::uuid
              AND embedding IS NULL
            ORDER BY path ASC
            """,
            document_id,
        )

    if not rows:
        logger.info(
            f"[embed_document_nodes] No un-embedded nodes found for document_id={document_id}. "
            "Either already embedded or document has no nodes yet."
        )
        return {"status": "skipped", "reason": "no un-embedded nodes", "document_id": document_id}

    logger.info(f"[embed_document_nodes] Found {len(rows)} node(s) to embed.")

    # 2. Build texts: combine heading + content for richer semantic representation.
    #    Truncate each text to 600 chars to optimize cost, speed, and precision (consistent with inline save).
    node_ids = [str(r["id"]) for r in rows]
    texts = [
        f"{r['heading']}\n{(r['content'] or '')[:600]}"
        for r in rows
    ]

    # 3. Generate embeddings in batches of 50 (avoids payload size limits).
    BATCH_SIZE = 50
    all_vectors: list = []
    for batch_start in range(0, len(texts), BATCH_SIZE):
        batch_texts = texts[batch_start : batch_start + BATCH_SIZE]
        try:
            batch_vecs = await get_embeddings(batch_texts)
            all_vectors.extend(batch_vecs)
            logger.info(
                f"[embed_document_nodes] Embedded batch "
                f"{batch_start // BATCH_SIZE + 1}/{(len(texts) - 1) // BATCH_SIZE + 1} "
                f"({len(batch_texts)} texts) for document_id={document_id}"
            )
        except Exception as embed_err:
            # If embedding agent is not configured, fail the job so it retries later
            # (operator may set up the agent and retry).
            logger.error(
                f"[embed_document_nodes] Embedding batch failed: {embed_err}. "
                "Job will retry (check active_embedding_agent_id in system_settings)."
            )
            raise

    # 4. Write embeddings back to the database one row at a time.
    #    Using individual UPDATEs inside a transaction is safe and avoids
    #    asyncpg's lack of native executemany with vector type.
    updated = 0
    async with pool.acquire() as conn:
        async with conn.transaction():
            for node_id, vector in zip(node_ids, all_vectors):
                await conn.execute(
                    """
                    UPDATE document_nodes
                    SET embedding = $1::vector
                    WHERE id = $2::uuid
                    """,
                    str(vector), node_id,
                )
                updated += 1

    logger.info(
        f"[embed_document_nodes] SUCCESS: wrote embeddings for {updated}/{len(node_ids)} nodes "
        f"(document_id={document_id}, project_id={project_id})."
    )
    return {
        "status": "success",
        "document_id": document_id,
        "project_id":  project_id,
        "nodes_embedded": updated,
    }


async def handle_embed_artifact_nodes(payload: dict) -> dict:
    """
    Handler for the 'embed_artifact_nodes' background job.

    Fetches all document_nodes that belong to the given artifact_id and have no
    embedding yet, generates vector embeddings in batches of 50, and writes them
    back to document_nodes.embedding (pgvector vector(1536)).

    This completes the full Hybrid RAG pipeline for NEW PROJECT generated artifacts
    (BRD, SOW, DB Schema, etc.): after save_artifact_node() inserts nodes (which
    are immediately searchable via trigram + ltree + zero-shot), this job makes
    them also discoverable via pgvector cosine similarity search (STEP 6.5a).

    Payload keys:
        artifact_id (str): UUID of the generated_artifact whose nodes need embedding.
        project_id  (str): UUID of the project (used for logging).
    """
    from src.database.db import get_pool
    from src.agents.utils import get_embeddings

    artifact_id = payload.get("artifact_id")
    project_id  = payload.get("project_id")

    if not artifact_id:
        raise ValueError("embed_artifact_nodes: payload missing 'artifact_id'")

    logger.info(
        f"[embed_artifact_nodes] Starting embedding for "
        f"artifact_id={artifact_id}, project_id={project_id}"
    )

    pool = await get_pool()

    # 1. Fetch all nodes for this artifact that still need an embedding.
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            """
            SELECT id, heading, content
            FROM document_nodes
            WHERE artifact_id = $1::uuid
              AND embedding IS NULL
            ORDER BY path ASC
            """,
            artifact_id,
        )

    if not rows:
        logger.info(
            f"[embed_artifact_nodes] No un-embedded nodes found for artifact_id={artifact_id}. "
            "Either already embedded or artifact has no nodes."
        )
        return {"status": "skipped", "reason": "no un-embedded nodes", "artifact_id": artifact_id}

    logger.info(f"[embed_artifact_nodes] Found {len(rows)} node(s) to embed.")

    # 2. Build texts: heading + content (truncated at 600 chars per node to align with inline save).
    node_ids = [str(r["id"]) for r in rows]
    texts = [
        f"{r['heading']}\n{(r['content'] or '')[:600]}"
        for r in rows
    ]

    # 3. Generate embeddings in batches of 50.
    BATCH_SIZE = 50
    all_vectors: list = []
    for batch_start in range(0, len(texts), BATCH_SIZE):
        batch_texts = texts[batch_start : batch_start + BATCH_SIZE]
        try:
            batch_vecs = await get_embeddings(batch_texts)
            all_vectors.extend(batch_vecs)
            logger.info(
                f"[embed_artifact_nodes] Embedded batch "
                f"{batch_start // BATCH_SIZE + 1}/{(len(texts) - 1) // BATCH_SIZE + 1} "
                f"({len(batch_texts)} texts) for artifact_id={artifact_id}"
            )
        except Exception as embed_err:
            logger.error(
                f"[embed_artifact_nodes] Embedding batch failed: {embed_err}. "
                "Job will retry (check active_embedding_agent_id in system_settings)."
            )
            raise

    # 4. Write embeddings back in a single transaction.
    updated = 0
    async with pool.acquire() as conn:
        async with conn.transaction():
            for node_id, vector in zip(node_ids, all_vectors):
                await conn.execute(
                    """
                    UPDATE document_nodes
                    SET embedding = $1::vector
                    WHERE id = $2::uuid
                    """,
                    str(vector), node_id,
                )
                updated += 1

    logger.info(
        f"[embed_artifact_nodes] SUCCESS: wrote embeddings for {updated}/{len(node_ids)} nodes "
        f"(artifact_id={artifact_id}, project_id={project_id})."
    )
    return {
        "status": "success",
        "artifact_id": artifact_id,
        "project_id":  project_id,
        "nodes_embedded": updated,
    }


def register_all_handlers():
    """Register all available queue handlers with the singleton worker registry."""
    register_handler("generate_artifact", handle_generate_artifact)
    register_handler("run_validation_audit", handle_run_validation_audit)
    register_handler("embed_document_nodes", handle_embed_document_nodes)
    register_handler("embed_artifact_nodes", handle_embed_artifact_nodes)
    logger.info("All background job queue handlers registered successfully.")
