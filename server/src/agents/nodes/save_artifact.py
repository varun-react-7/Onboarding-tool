import os
import json
import logging
from datetime import datetime
from pathlib import Path
import asyncio
import re
from typing import Dict, Any
from src.agents.state import AgentState
from src.database.db import get_pool, insert_record, upload_to_storage, _storage_root

logger = logging.getLogger("onboarding_agents_nodes.save_artifact")

async def save_artifact_node(state: AgentState) -> Dict[str, Any]:
    """Saves the artifact and executes Hierarchical Indexing (ltree + AI Summarization)."""
    logger.info("--- SAVING & HIERARCHICAL INDEXING ---")
    
    content = state.get("generated_content")
    if not content: return {"errors": ["No content"]}

    try:
        pool = await get_pool()
        
        # ── STEP 0: SURGICAL MERGE LOGIC ─────────────────────────────────────────
        is_json_response = content.strip().startswith("[") or "{\"path\":" in content or "```json" in content
        
        if is_json_response:
            logger.info(f"Content-Aware Merge Triggered (Flag: {state.get('is_surgical_edit')})")
            try:
                match = re.search(r'(\[\s*\{\s*"path":.*\}\s*\])', content, re.DOTALL | re.IGNORECASE)
                if not match: match = re.search(r'\[.*\]', content, re.DOTALL)
                
                if match:
                    updates = json.loads(match.group(1) if match.groups() else match.group())
                    logger.info(f"Found {len(updates)} updates.")
                    
                    async with pool.acquire(timeout=10) as conn:
                        latest_artifact_id = await conn.fetchval("""
                            SELECT id FROM generated_artifacts
                            WHERE project_id = $1::uuid AND artifact_type ILIKE $2
                            ORDER BY created_at DESC LIMIT 1
                        """, state["project_id"], state["document_type"])

                        old_nodes = await conn.fetch("""
                            SELECT path, heading, content, level, summary, feature_tags 
                            FROM document_nodes 
                            WHERE artifact_id = $1::uuid
                            ORDER BY path ASC
                        """, latest_artifact_id) if latest_artifact_id else []
                    
                    if old_nodes:
                        update_map = {u['path']: u['content'] for u in updates}
                        merged_nodes = []
                        for node in old_nodes:
                            if node['path'] in update_map:
                                new_content = update_map[node['path']]
                                if new_content != "REMOVED":
                                    merged_nodes.append({**dict(node), "content": new_content})
                            else:
                                merged_nodes.append(dict(node))
                        
                        content = "\n\n".join([n['content'] for n in merged_nodes])
                        state["generated_content"] = content
                        logger.info(f"Successfully merged JSON into Markdown ({len(content)} chars)")
                    else:
                        logger.info("No base nodes found for merge.")
                else:
                    logger.warning("Regex failed to find JSON array despite detection.")
            except Exception as e:
                logger.error(f"Surgical Merge Failure (Safe Fallback): {e}")

        # Surgical fallback: model returned raw text for a single target path
        if state.get("is_surgical_edit") and not is_json_response:
            target_paths = state.get("target_paths", [])
            if len(target_paths) == 1:
                logger.info(f"Surgical Fallback: single target path={target_paths[0]}. Merging manually.")
                try:
                    async with pool.acquire(timeout=10) as conn:
                        latest_artifact_id = await conn.fetchval("""
                            SELECT id FROM generated_artifacts
                            WHERE project_id = $1::uuid AND artifact_type ILIKE $2
                            ORDER BY created_at DESC LIMIT 1
                        """, state["project_id"], state["document_type"])

                        old_nodes = await conn.fetch("""
                            SELECT path, heading, content, level, summary, feature_tags 
                            FROM document_nodes 
                            WHERE artifact_id = $1::uuid
                            ORDER BY path ASC
                        """, latest_artifact_id) if latest_artifact_id else []
                    
                    if old_nodes:
                        merged_nodes = []
                        for node in old_nodes:
                            if node['path'] == target_paths[0]:
                                merged_nodes.append({**dict(node), "content": content})
                            else:
                                merged_nodes.append(dict(node))
                        content = "\n\n".join([n['content'] for n in merged_nodes])
                        state["generated_content"] = content
                        logger.info("Successfully merged raw text surgical edit into full document.")
                except Exception as merge_err:
                    logger.error(f"Failed to merge raw text surgical edit: {merge_err}")

        # ── STEP 1: FETCH METADATA & GUARD AGAINST DELETED PROJECT ───────────────
        #
        # ROOT CAUSE FIX: Before attempting any DB insert, verify the project still
        # exists in the projects table.  If the project was deleted between the time
        # the job was enqueued and now, insert_record() in STEP 4 will crash with a
        # FK violation:
        #   "insert or update on table generated_artifacts violates foreign key
        #    constraint generated_artifacts_project_id_fkey —
        #    Key (project_id)=(<uuid>) is not present in table projects."
        #
        # That FK exception is deliberately classified as non-retryable in
        # job_queue.py (_is_non_retryable), so raising here with a clear message
        # causes the job to be marked 'failed' immediately — no phantom AI retries.
        project_name = "Project"
        client_name = "Client"
        client_id = state.get("client_id")
        async with pool.acquire() as conn:
            proj = await conn.fetchrow(
                "SELECT p.name as p_name, c.name as c_name, c.id as c_id "
                "FROM projects p JOIN clients c ON p.client_id = c.id WHERE p.id = $1",
                state["project_id"]
            )

        if not proj:
            # Raise with the FK-violation phrase so _is_non_retryable() catches it
            # in job_queue.py and the job is failed permanently without any retries.
            raise Exception(
                f"Project '{state['project_id']}' is not present in table 'projects'. "
                "It may have been deleted after the generation job was enqueued. "
                "This job cannot be retried — violates foreign key constraint "
                "generated_artifacts_project_id_fkey."
            )

        project_name = proj['p_name'].replace(" ", "_")
        client_name  = proj['c_name'].replace(" ", "_")
        client_id    = str(proj['c_id'])

        logger.info(f"[SAVE] Verified project exists: '{proj['p_name']}' (client: '{proj['c_name']}')")

        # ── STEP 2: SAVE FILE TO STORAGE ─────────────────────────────────────────
        timestamp = datetime.now().strftime("%Y%m%d%H%M%S")
        doc_type  = state["document_type"].replace(" ", "_")
        sub_path  = os.path.join(doc_type, f"{doc_type}_{timestamp}.txt")

        storage_res = await upload_to_storage(
            "artifacts", sub_path, content.encode("utf-8"),
            client_id=client_id, client_name=client_name,
            project_id=state["project_id"], project_name=project_name,
        )

        storage_root   = _storage_root()
        full_file_path = Path(storage_res["path"]).resolve()
        try:
            relative_path = full_file_path.relative_to(storage_root).as_posix()
        except ValueError as e:
            logger.error(
                f"save_artifact: full path '{full_file_path}' is not relative to "
                f"storage root '{storage_root}' — attempting path suffix extraction. Error: {e}"
            )
            path_str = str(full_file_path).replace("\\", "/")
            if "/artifacts/" in path_str:
                relative_path = path_str[path_str.find("/artifacts/") + 1:]
            elif "artifacts" in path_str:
                relative_path = path_str[path_str.find("artifacts"):]
            else:
                logger.warning(f"Could not extract relative path from {full_file_path}. Using filename only.")
                relative_path = Path(full_file_path).name

        logger.info(f"[SAVE] storage_root='{storage_root}'  relative_path='{relative_path}'")

        # ── STEP 3: DETERMINE REGENERATION & COLLECT STALE ARTIFACT IDS ──────────
        # CRITICAL: runs BEFORE insert_record() in STEP 4 so stale_ids only contains
        # OLD artifact IDs — the new artifact does not exist yet at this point.
        async with pool.acquire() as conn:
            stale_artifact_ids = await conn.fetch("""
                SELECT id FROM generated_artifacts
                WHERE project_id = $1::uuid AND artifact_type ILIKE $2
                ORDER BY created_at DESC
            """, state["project_id"], state["document_type"])

        stale_ids = [str(row['id']) for row in stale_artifact_ids]
        is_regeneration = len(stale_ids) > 0
        logger.info(
            f"[SAVE] is_regeneration={is_regeneration}, "
            f"stale_artifact_count={len(stale_ids)} — nodes will be purged after indexing."
        )

        # ── STEP 3b: SNAPSHOT OLD NODES FOR CHANGE DIFF (before new artifact exists) ──
        # We capture the previous version's heading→content map NOW, while the old
        # artifact's nodes are still alive. After STEP 5 inserts new nodes and STEP 6
        # purges old ones, this snapshot is the only source of "what changed".
        old_node_map: Dict[str, str] = {}
        if is_regeneration and stale_ids:
            try:
                async with pool.acquire(timeout=10) as conn:
                    old_rows = await conn.fetch("""
                        SELECT heading, content
                        FROM document_nodes
                        WHERE artifact_id = $1::uuid
                        ORDER BY path ASC
                    """, stale_ids[0])  # stale_ids[0] = most recent previous artifact
                old_node_map = {r['heading'].strip(): r['content'] for r in old_rows}
                logger.info(f"[SAVE] Snapshotted {len(old_node_map)} old nodes for change diff.")
            except Exception as snap_err:
                logger.warning(f"[SAVE] Old-node snapshot failed (non-fatal): {snap_err}")

        # ── STEP 4: INSERT NEW ARTIFACT RECORD ───────────────────────────────────
        new_artifact = await insert_record("generated_artifacts", {
            "client_id":         client_id,
            "project_id":        state["project_id"],
            "agent_id":          state.get("agent_id"),
            "user_id":           state.get("user_id"),
            "model":             state.get("model"),
            "artifact_type":     state["document_type"],
            "storage_path":      relative_path,
            "status":            "done",
            "tokens_used":       state.get("tokens_used", 0),
            "prompt_tokens":     state.get("prompt_tokens", 0),
            "completion_tokens": state.get("completion_tokens", 0),
            "total_tokens":      state.get("tokens_used", 0),
            "trace_id":          state.get("trace_id"),
            "is_regeneration":   is_regeneration,
        })
        artifact_id = new_artifact["id"]
        logger.info(f"[SAVE] New artifact record created: id={artifact_id}")

        # ── STEP 5: HIERARCHICAL INDEXING ────────────────────────────────────────
        from src.agents.utils import parse_markdown_to_nodes, summarize_and_tag_node, get_agent_for_purpose
        
        document_type = state["document_type"]

        if state.get("is_surgical_edit") and 'merged_nodes' in locals():
            logger.info("Surgical: Re-using existing summaries for unchanged nodes.")
            nodes = merged_nodes
        else:
            nodes = parse_markdown_to_nodes(content, state["project_id"])
            
        indexing_agent = await get_agent_for_purpose("indexing")
        if not indexing_agent or not indexing_agent.get("api_key"):
            logger.warning("No valid Indexing Agent configured. Skipping AI summarization.")
            indexing_agent = {"name": "Default Indexer", "model": "unknown", "api_key": None}
        
        if indexing_agent and indexing_agent.get("api_key"):
            # ── Model-aware LLM config ───────────────────────────────────────────
            # Timeout and concurrency are tuned per model family:
            #   Gemini 2.0 Flash (free-tier OpenRouter): slow, tight RPM → timeout=150, semaphore=3
            #   Mistral 7B (free-tier OpenRouter): fast (3-8s), higher RPM → timeout=40, semaphore=6
            #   Paid-tier any model: can raise semaphore to 10+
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
                # OpenRouter proxied GPT-4o-mini — tight RPM causes truncated bodies
                # when more than 2 concurrent requests are in-flight.
                _llm_timeout  = 60
                _semaphore_n  = 2
                _init_backoff = 12.0
            else:
                # Safe defaults for any other model
                _llm_timeout  = 60
                _semaphore_n  = 3
                _init_backoff = 10.0

            from langchain_openai import ChatOpenAI
            llm = ChatOpenAI(
                model=indexing_agent['model'],
                openai_api_key=indexing_agent['api_key'],
                openai_api_base=os.getenv("OPENROUTER_BASE_URL"),
                temperature=0.1,
                max_retries=0,  # CRITICAL: must be 0. SDK retries bypass invoke_llm_with_retry
                                # entirely — the SDK retries ainvoke() internally, exhausts
                                # all attempts, then raises the last bad response body
                                # (e.g. '\r\n  "summary"') as the exception message.
                                # Setting 0 forces the SDK to raise immediately on first
                                # failure so our retry loop (with Retry-After honoring) runs.
                timeout=_llm_timeout,
            )
            logger.info(
                f"[SAVE] Indexing LLM config: model={indexing_agent['model']}, "
                f"timeout={_llm_timeout}s, semaphore={_semaphore_n}, backoff={_init_backoff}s"
            )

            semaphore = asyncio.Semaphore(_semaphore_n)

            # ── Circuit breaker ───────────────────────────────────────────────────
            # If the indexing model is completely broken (returns '\r\n  "summary"'
            # immediately on every call), every node would wait for the full outer
            # timeout (160s for Mistral) before falling back — 28 nodes × 160s ÷ 2
            # concurrent = 37 minutes just to produce heading-only summaries.
            #
            # Root cause: free-tier OpenRouter models sometimes return a partial HTTP
            # body immediately (0ms latency), not a rate-limit.  No amount of delay
            # between calls will fix a broken model response.
            #
            # Fix: track consecutive truncated-body failures.  After 3 in a row,
            # trip the circuit and skip LLM calls for all remaining nodes so the
            # fallback path is instant rather than 160s per node.
            _cb = {"consecutive": 0, "tripped": False}
            _CIRCUIT_BREAK_THRESHOLD = 3

            async def sem_summarize(n, node_index: int):
                if n.get('summary') and n['path'] not in state.get('target_paths', []):
                    return n['summary'], n.get('feature_tags', [])

                # Circuit breaker: model known-broken — skip LLM entirely
                if _cb["tripped"]:
                    return n['heading'], [n['heading'].strip()]

                node_trace_id = f"{state.get('trace_id', '')}_{node_index:03d}"

                async def _emit_error_log(msg: str):
                    """Best-effort Loki log for any indexing failure — never raises."""
                    try:
                        from src.agents.utils import log_ai_interaction
                        from src.utils.observability import log_ai_pipeline
                        # Direct Loki write — bypasses DB user-email lookup so a DB
                        # blip cannot itself silence the observability log.
                        log_ai_pipeline(
                            trace_id=node_trace_id or "",
                            agent_name=indexing_agent.get("name", "Indexing Agent"),
                            model_used=indexing_agent.get("model", "unknown"),
                            purpose="indexing",
                            prompt_version="1.0",
                            input_text=n.get("heading", ""),
                            output_text=None,
                            raw_response=None,
                            prompt_tokens=0,
                            completion_tokens=0,
                            latency_ms=0.0,
                            response_status="error",
                            retry_count=0,
                            error_type="Indexing Failure",
                            cost=0.0,
                            tool_calls=[],
                            agent_communication="",
                            task_flow=f"indexing node {n.get('heading', '')}",
                            vector_db_usage="None",
                            hallucination_score=0.0,
                            failed_tool_calls=1,
                            timeout_rate=0.0,
                            user_corrections=None,
                            project_id=str(state.get("project_id") or ""),
                            user_email="system_pipeline@agency.com",
                        )
                    except Exception as log_err:
                        # If even direct Loki write fails, at least print to stderr
                        logger.warning(f"_emit_error_log failed (non-fatal): {log_err}")

                def _is_truncated_body(err_str: str) -> bool:
                    return any(p in err_str for p in ['"summary"', '"tags"', "\r\n  \"", "\\r\\n"])

                try:
                    async with semaphore:
                        # ROOT CAUSE FIX: Re-check circuit breaker INSIDE the semaphore.
                        # asyncio.gather starts ALL N coroutines immediately — they all
                        # pass the outer _cb["tripped"] check (False) before any LLM call
                        # has been made, then queue on the semaphore.  By the time tasks
                        # 4-N acquire the semaphore, earlier tasks may have already tripped
                        # the circuit.  Without this inner check, all queued tasks still
                        # call the LLM despite the circuit being open.
                        if _cb["tripped"]:
                            return n['heading'], [n['heading'].strip()]

                        result = await asyncio.wait_for(
                            summarize_and_tag_node(
                                n, indexing_agent, llm=llm,
                                project_id=state.get("project_id"),
                                trace_id=node_trace_id,
                                init_backoff=_init_backoff,
                            ),
                            timeout=_llm_timeout * 4,  # Outer guard = LLM timeout x 4 retries.
                                                        # Mistral: 40x4=160s. Gemini: 150x4=600s.
                                                        # Prevents a hung node blocking the slot.
                        )
                    # Success — reset consecutive-failure counter
                    _cb["consecutive"] = 0
                    return result
                except asyncio.TimeoutError:
                    logger.warning(f"Timeout indexing node: {n['heading']}")
                    await _emit_error_log(f"Outer timeout for node: {n['heading']}")
                    _cb["consecutive"] += 1
                    if _cb["consecutive"] == _CIRCUIT_BREAK_THRESHOLD:  # == not >= avoids repeat logs
                        logger.warning(
                            f"[CircuitBreaker] {_cb['consecutive']} consecutive timeouts — "
                            f"model '{indexing_agent.get('model')}' appears completely unresponsive. "
                            f"Skipping LLM for remaining nodes and using heading fallback."
                        )
                        _cb["tripped"] = True
                    return n['heading'], [n['heading'].strip()]
                except Exception as e:
                    err_str = str(e)
                    # Log first 120 chars — avoids flooding logs with full garbled LLM body.
                    err_preview = err_str[:120].replace('\r', '\\r').replace('\n', '\\n')
                    logger.error(f"[SAVE] Error indexing node '{n['heading']}': {err_preview!r}")
                    await _emit_error_log(err_preview)
                    # Trip circuit breaker on consecutive truncated-body failures
                    # (model returning '\r\n  "summary"' immediately on every call).
                    if _is_truncated_body(err_str):
                        _cb["consecutive"] += 1
                        if _cb["consecutive"] == _CIRCUIT_BREAK_THRESHOLD:  # == not >= avoids repeat logs
                            logger.warning(
                                f"[CircuitBreaker] {_cb['consecutive']} consecutive truncated-body "
                                f"errors from '{indexing_agent.get('model')}' — model is broken "
                                f"(not rate-limited). Skipping LLM for remaining nodes."
                            )
                            _cb["tripped"] = True
                    else:
                        _cb["consecutive"] = 0  # non-truncated error; don't count toward circuit
                    return n['heading'], [n['heading'].strip()]

            logger.info(
                f"[SAVE] Starting indexing: {len(nodes)} nodes "
                f"(model='{indexing_agent.get('model')}', concurrency={_semaphore_n}, "
                f"timeout={_llm_timeout}s, backoff={_init_backoff}s)"
            )
            results = await asyncio.gather(*[sem_summarize(n, i) for i, n in enumerate(nodes)])
            if _cb["tripped"]:
                logger.warning(
                    f"[SAVE] Circuit breaker was active during indexing — "
                    f"{len(nodes)} nodes indexed with heading fallback (no AI summaries). "
                    f"Consider switching the indexing model in Generation Config."
                )
            
            async with pool.acquire(timeout=30) as conn:
                async with conn.transaction():
                    for node, (summary, tags) in zip(nodes, results):
                        if not isinstance(tags, list):
                            tags = []
                        if not tags:
                            tags = [node['heading'].strip()]
                        if not isinstance(summary, str):
                            summary = node['heading']
                        tags_value = json.dumps(tags)
                        await conn.execute("""
                            INSERT INTO document_nodes
                                (artifact_id, project_id, path, level, heading, content,
                                 summary, feature_tags, document_type)
                            VALUES ($1::uuid, $2::uuid, $3::ltree, $4, $5, $6, $7, $8, $9)
                        """,
                            artifact_id, state["project_id"],
                            node['path'], node['level'], node['heading'], node['content'],
                            summary, tags_value, document_type,
                        )

            logger.info(f"[SAVE] Inserted {len(nodes)} new nodes for artifact_id={artifact_id}.")

        else:
            async with pool.acquire(timeout=30) as conn:
                async with conn.transaction():
                    for node in nodes:
                        fallback_tags = json.dumps([node['heading'].strip()])
                        await conn.execute("""
                            INSERT INTO document_nodes
                                (artifact_id, project_id, path, level, heading, content,
                                 feature_tags, document_type)
                            VALUES ($1::uuid, $2::uuid, $3::ltree, $4, $5, $6, $7, $8)
                        """,
                            artifact_id, state["project_id"],
                            node['path'], node['level'], node['heading'], node['content'],
                            fallback_tags, document_type,
                        )
            logger.info(f"[SAVE] Inserted {len(nodes)} new nodes (no AI summaries) for artifact_id={artifact_id}.")

        # ── STEP 5b (Hybrid RAG): Synchronous Inline Vector Embedding ────────────────
        # BUG FIX: Populates document_nodes.embedding inline so they are immediately 
        # searchable in the pgvector cosine search path (STEP 6.5a in retrieval.py) on 
        # the very next request. Uses a 600-character limit to maximize speed and cost-efficiency.
        # Uses async job queue as a fallback if the embedding agent or network call fails.
        _inline_embed_ok = False
        try:
            from src.agents.utils import get_embeddings
            
            # Fetch newly-inserted nodes for this artifact that need an embedding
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
            
            if rows:
                logger.info(f"[SAVE] Synchronously generating inline embeddings for {len(rows)} nodes...")
                node_ids = [str(r["id"]) for r in rows]
                texts = [
                    f"{r['heading']}\n{(r['content'] or '')[:600]}"
                    for r in rows
                ]
                
                # Generate embeddings in batches of 50
                BATCH_SIZE = 50
                all_vectors = []
                for batch_start in range(0, len(texts), BATCH_SIZE):
                    batch_texts = texts[batch_start : batch_start + BATCH_SIZE]
                    batch_vecs = await get_embeddings(batch_texts)
                    all_vectors.extend(batch_vecs)
                
                # Write embeddings back to the database in a single transaction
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
                logger.info(f"[SAVE] Inline embedding complete. Wrote embeddings for {len(node_ids)} nodes.")
                _inline_embed_ok = True
            else:
                logger.info("[SAVE] No un-embedded nodes found for inline embedding.")
                _inline_embed_ok = True
                
        except Exception as _inline_embed_err:
            logger.warning(
                f"[SAVE] Inline embedding failed — falling back to background job: {_inline_embed_err}"
            )
            _inline_embed_ok = False

        if not _inline_embed_ok:
            try:
                from src.utils.job_queue import enqueue_job
                await enqueue_job(
                    "embed_artifact_nodes",
                    {
                        "artifact_id": str(artifact_id),
                        "project_id":  state["project_id"],
                    },
                    max_attempts=3,
                )
                logger.info(f"[SAVE] Fallback: Enqueued embed_artifact_nodes job for artifact_id={artifact_id}")
            except Exception as _embed_job_err:
                logger.warning(f"[SAVE] Fallback: Failed to enqueue embed_artifact_nodes job (non-fatal): {_embed_job_err}")

        # ── STEP 5c: BUILD CHANGE SUMMARY ────────────────────────────────────────
        # Now that new nodes are committed, diff them against the old-node snapshot
        # captured in STEP 3b. This runs BEFORE the purge so nothing is lost.
        #
        # Shape returned to the API:
        #   {
        #     "is_first_generation": bool,
        #     "added":    [{ "heading": str, "summary": str }],
        #     "modified": [{ "heading": str, "summary": str }],
        #     "removed":  [str],          # heading only — content is gone
        #   }
        change_summary: Dict[str, Any] = {
            "is_first_generation": not is_regeneration,
            "added": [],
            "modified": [],
            "removed": [],
        }

        if is_regeneration and old_node_map:
            try:
                async with pool.acquire(timeout=10) as conn:
                    new_rows = await conn.fetch("""
                        SELECT heading, content, summary
                        FROM document_nodes
                        WHERE artifact_id = $1::uuid
                        ORDER BY path ASC
                    """, artifact_id)

                new_node_map: Dict[str, Dict] = {
                    r['heading'].strip(): {"content": r['content'], "summary": r['summary'] or ""}
                    for r in new_rows
                }

                old_headings = set(old_node_map.keys())
                new_headings = set(new_node_map.keys())

                # Added sections — brand new headings
                for h in sorted(new_headings - old_headings):
                    change_summary["added"].append({
                        "heading": h,
                        "summary": new_node_map[h]["summary"],
                    })

                # Removed sections — headings that no longer exist
                change_summary["removed"] = sorted(list(old_headings - new_headings))

                # Modified sections — same heading, different content
                for h in sorted(new_headings & old_headings):
                    old_c = old_node_map[h]
                    new_c = new_node_map[h]["content"]
                    # Lightweight diff: length change OR first-500-char fingerprint changed
                    if len(old_c) != len(new_c) or old_c[:500] != new_c[:500]:
                        change_summary["modified"].append({
                            "heading": h,
                            "summary": new_node_map[h]["summary"],
                        })

                total_changes = (
                    len(change_summary["added"]) +
                    len(change_summary["modified"]) +
                    len(change_summary["removed"])
                )
                logger.info(
                    f"[SAVE] Change summary built: "
                    f"+{len(change_summary['added'])} added, "
                    f"~{len(change_summary['modified'])} modified, "
                    f"-{len(change_summary['removed'])} removed "
                    f"({total_changes} total changes)."
                )
            except Exception as diff_err:
                logger.warning(f"[SAVE] Change summary diff failed (non-fatal): {diff_err}")

        # ── STEP 6: PURGE STALE ARTIFACT NODES ───────────────────────────────────
        if stale_ids:
            try:
                async with pool.acquire(timeout=15) as conn:
                    stale_count = await conn.fetchval(
                        """
                        SELECT COUNT(*) FROM document_nodes
                        WHERE artifact_id = ANY($1::uuid[])
                          AND artifact_id != $2::uuid
                        """,
                        stale_ids, artifact_id
                    )
                    await conn.execute(
                        """
                        DELETE FROM document_nodes
                        WHERE artifact_id = ANY($1::uuid[])
                          AND artifact_id != $2::uuid
                        """,
                        stale_ids, artifact_id
                    )
                logger.info(
                    f"[SAVE] Purged {stale_count or 0} stale nodes from "
                    f"{len(stale_ids)} old artifact(s): {stale_ids}"
                )
            except Exception as purge_err:
                logger.error(f"[SAVE] Failed to purge stale nodes (non-fatal): {purge_err}")

        # ── STEP 7: BUILD HIERARCHICAL MAP FROM DB & UPDATE ARTIFACT ─────────────
        async with pool.acquire(timeout=10) as conn:
            map_rows = await conn.fetch("""
                SELECT path::text, level, heading, summary, feature_tags, document_type
                FROM document_nodes
                WHERE artifact_id = $1::uuid
                ORDER BY path ASC
            """, artifact_id)

        hierarchical_map = []
        for row in map_rows:
            tags = row['feature_tags']
            if isinstance(tags, str):
                try:
                    tags = json.loads(tags)
                except Exception:
                    tags = []
            hierarchical_map.append({
                "path":          row['path'],
                "level":         row['level'],
                "heading":       row['heading'],
                "summary":       row['summary'] or "",
                "feature_tags":  tags if isinstance(tags, list) else [],
                "document_type": row['document_type'],
            })

        async with pool.acquire(timeout=10) as conn:
            await conn.execute("""
                UPDATE generated_artifacts 
                SET is_indexed = true, hierarchical_map = $1 
                WHERE id = $2::uuid
            """, json.dumps(hierarchical_map), artifact_id)
            
        logger.info(
            f"[SAVE] SUCCESS: Indexed {len(nodes)} nodes for {document_type} "
            f"(artifact_id={artifact_id}, path='{relative_path}'). "
            f"Hierarchical map derived from DB ({len(hierarchical_map)} entries)."
        )
        return {
            "artifact_id":       str(artifact_id),
            "storage_path":      relative_path,
            "generated_content": content,
            "change_summary":    change_summary,
            "is_surgical_edit":  False,
            "target_paths":      [],
        }

    except Exception as e:
        logger.error(f"Error in save_artifact_node: {e}", exc_info=True)
        return {"errors": [str(e)]}
