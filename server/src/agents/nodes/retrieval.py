import os
import re
import json
import logging
import asyncio
import time
from typing import Dict, Any
from src.agents.state import AgentState
from src.database.db import get_pool

logger = logging.getLogger("onboarding_agents_nodes.retrieval")

async def retrieve_context_node(state: AgentState) -> Dict[str, Any]:
    """Retrieves context from BOTH generated artifacts and uploaded source documents (Hierarchical)."""
    doc_type = state.get("document_type", "UNKNOWN")
    project_id = state.get("project_id")

    logger.info("=" * 70)
    logger.info(f"[RETRIEVAL] START — document_type={doc_type}, project_id={project_id}")
    logger.info(f"[RETRIEVAL] State flags — force_scratch={state.get('force_scratch')}, "
                f"has_generated_content={bool(state.get('generated_content'))}, "
                f"is_surgical_edit={state.get('is_surgical_edit')}, "
                f"manual_notes_present={bool(state.get('manual_notes'))}, "
                f"is_validation_regeneration={state.get('is_validation_regeneration')}")
    logger.info("=" * 70)

    if not project_id:
        logger.warning("[RETRIEVAL] No project_id in state — returning empty context.")
        return {"context_chunks": []}

    try:
        from src.agents.utils import hybrid_navigate, get_agent_for_purpose
        pool = await get_pool()

        # ── Early project existence check ──────────────────────────────────
        # If the project was deleted after the generate_artifact job was enqueued,
        # every subsequent step returns 0 rows and the navigation + generation LLMs
        # are called with empty context before save_artifact_node eventually raises
        # a non-retryable FK exception — wasting API tokens and latency.
        # Checking here costs one cheap SELECT and short-circuits the entire pipeline
        # via should_continue_retrieval() → END when errors are set.
        async with pool.acquire() as _chk:
            _project_exists = await _chk.fetchval(
                "SELECT 1 FROM projects WHERE id = $1::uuid LIMIT 1", project_id
            )
        if not _project_exists:
            logger.error(
                f"[RETRIEVAL] Project '{project_id}' not found in projects table — "
                "deleted after job was enqueued. Aborting to prevent wasted LLM calls."
            )
            return {"errors": [
                f"Project '{project_id}' not found — generate_artifact job aborted "
                "(project was deleted after enqueue)."
            ]}

        # ── STEP 1: Draft Recovery ──────────────────────────────────────────
        logger.info("[STEP 1] Draft recovery check...")
        if not state.get("generated_content") and not state.get("force_scratch"):
            async with pool.acquire() as conn:
                last_art = await conn.fetchrow("""
                    SELECT id, storage_path FROM generated_artifacts 
                    WHERE project_id = $1::uuid AND artifact_type ILIKE $2 
                    ORDER BY created_at DESC LIMIT 1
                """, project_id, state["document_type"])

                if last_art:
                    logger.info(f"[STEP 1] Found existing artifact: id={last_art['id']}, path={last_art['storage_path']}")
                    # Use resolve_storage_path() — identical to read_text_file() and
                    # download_artifact_pdf() — so relative, absolute, and legacy
                    # Windows paths are all handled correctly in every environment.
                    from src.database.db import resolve_storage_path
                    full_path = resolve_storage_path(last_art['storage_path'])
                    if full_path.exists():
                        try:
                            with open(full_path, "r", encoding="utf-8") as f:
                                draft_content = f.read()
                            if draft_content.strip().startswith("[") and '"path":' in draft_content:
                                logger.warning("[STEP 1] Detected corrupted JSON draft — ignoring for recovery.")
                                state["generated_content"] = None
                            else:
                                state["generated_content"] = draft_content
                                logger.info(f"[STEP 1] Loaded existing draft for refinement — "
                                            f"length={len(draft_content)} chars.")
                        except Exception as e:
                            logger.error(f"[STEP 1] Error reading existing draft: {e}")
                    else:
                        logger.warning(f"[STEP 1] Artifact file not found on disk: {full_path}")
                else:
                    logger.info(f"[STEP 1] No existing artifact found for type='{doc_type}' — fresh generation.")
        else:
            reason = "force_scratch=True" if state.get("force_scratch") else "generated_content already loaded"
            logger.info(f"[STEP 1] Draft recovery skipped — {reason}.")

        # ── STEP 2: Fetch Maps from Artifacts & Sources ────────────────────
        logger.info("[STEP 2] Fetching hierarchical maps from DB...")
        async with pool.acquire() as conn:
            artifact_rows = await conn.fetch("""
                SELECT id, hierarchical_map, artifact_type FROM (
                    SELECT DISTINCT ON (artifact_type) id, hierarchical_map, artifact_type, created_at
                    FROM generated_artifacts 
                    WHERE project_id = $1::uuid AND is_indexed = true 
                    AND NOT (hierarchical_map::text ~* '"path":') -- Skip corrupted artifacts
                    ORDER BY artifact_type, created_at DESC
                ) AS latest_artifacts
                ORDER BY created_at DESC
            """, project_id)

            source_node_rows = await conn.fetch("""
                SELECT dn.path, dn.heading, dn.summary, dn.feature_tags
                FROM document_nodes dn
                WHERE dn.project_id = $1::uuid
                  AND dn.document_id IS NOT NULL
                  AND dn.artifact_id IS NULL
            """, project_id)

        logger.info(f"[STEP 2] DB returned {len(artifact_rows)} indexed artifact(s) and "
                    f"{len(source_node_rows)} source document node(s).")
        for art in artifact_rows:
            logger.info(f"[STEP 2]   artifact_id={art['id']}, type={art['artifact_type']}")

        latest_artifact_ids = [row['id'] for row in artifact_rows]

        # ── STEP 3: Build Unified Map ──────────────────────────────────────
        logger.info("[STEP 3] Building unified map for navigation...")
        unified_map = []
        skipped_current_doc_type = 0
        for row in artifact_rows:
            if state.get("generated_content") and row.get("artifact_type", "").lower() == doc_type.lower():
                skipped_current_doc_type += 1
                continue
            doc_map = row['hierarchical_map']
            if isinstance(doc_map, str):
                try:
                    doc_map = json.loads(doc_map)
                except Exception:
                    logger.warning(f"[STEP 3] Could not parse hierarchical_map for artifact {row['id']} — skipping.")
                    continue
            if doc_map and isinstance(doc_map, list):
                unified_map.extend(doc_map)

        for row in source_node_rows:
            tags = row['feature_tags']
            if isinstance(tags, str):
                try:
                    tags = json.loads(tags)
                except Exception:
                    tags = []
            unified_map.append({
                "path": row['path'], "heading": row['heading'], "summary": row['summary'],
                "feature_tags": tags if isinstance(tags, list) else []
            })

        logger.info(f"[STEP 3] Unified map built — {len(unified_map)} total entries "
                    f"(skipped {skipped_current_doc_type} artifact(s) matching current doc_type).")

        # ── STEP 4: Manual Notes & Query Assembly ──────────────────────────
        logger.info("[STEP 4] Assembling manual notes and query...")
        request_notes = state.get("manual_notes") or ""
        manual_notes_list = []
        if request_notes.strip():
            manual_notes_list.append(request_notes)

        async with pool.acquire() as conn:
            if request_notes.strip():
                try:
                    await conn.execute("""
                        INSERT INTO manual_notes (project_id, client_id, note_text)
                        VALUES ($1::uuid, $2::uuid, $3)
                    """, project_id, state.get("client_id"), request_notes)
                    logger.info(f"[STEP 4] Saved new manual note to DB — length={len(request_notes)} chars.")
                except Exception as e:
                    logger.error(f"[STEP 4] Error saving manual note: {e}")

            db_note_rows = await conn.fetch("""
                SELECT DISTINCT note_text FROM manual_notes 
                WHERE project_id = $1::uuid 
                ORDER BY note_text DESC LIMIT 10
            """, project_id)
            added_from_db = 0
            for r in db_note_rows:
                if r['note_text'] not in manual_notes_list:
                    manual_notes_list.append(r['note_text'])
                    added_from_db += 1
            logger.info(f"[STEP 4] DB returned {len(db_note_rows)} historical note(s); "
                        f"{added_from_db} new note(s) merged into context.")

            ui_note_rows = await conn.fetch("""
                SELECT n.content 
                FROM documents d
                JOIN document_nodes n ON n.document_id = d.id
                WHERE d.project_id = $1::uuid AND d.name LIKE 'manual_notes_%'
            """, project_id)
            added_from_ui = 0
            for r in ui_note_rows:
                if r['content'] not in manual_notes_list:
                    manual_notes_list.append(r['content'])
                    added_from_ui += 1
            if added_from_ui:
                logger.info(f"[STEP 4] Promoted {added_from_ui} UI manual note(s) to directives.")

        manual_notes = "\n".join(manual_notes_list).strip()
        query = manual_notes or f"Requirements for {doc_type}"
        logger.info(f"[STEP 4] Final query for trigram search — "
                    f"length={len(query)} chars, preview='{query[:120].replace(chr(10), ' ')}...'")

        # ── STEP 5: Fetch Router Settings ─────────────────────────────────
        logger.info("[STEP 5] Fetching router threshold & limits from system_settings...")
        router_threshold = 0.50
        local_limit = 10
        try:
            async with pool.acquire() as conn:
                thresh_row = await conn.fetchrow(
                    "SELECT value FROM system_settings WHERE key = 'router_confidence_threshold'")
                limit_row = await conn.fetchrow(
                    "SELECT value FROM system_settings WHERE key = 'router_max_local_nodes'")
                if thresh_row:
                    router_threshold = float(thresh_row['value'])
                    logger.info(f"[STEP 5] router_confidence_threshold loaded from DB: {router_threshold}")
                else:
                    logger.warning("[STEP 5] 'router_confidence_threshold' not found in system_settings — using default 0.50.")
                if limit_row:
                    local_limit = int(limit_row['value'])
                    logger.info(f"[STEP 5] router_max_local_nodes loaded from DB: {local_limit}")
                else:
                    logger.warning("[STEP 5] 'router_max_local_nodes' not found in system_settings — using default 10.")
        except Exception as e:
            logger.warning(f"[STEP 5] Failed to fetch router settings: {e}. Using defaults "
                           f"(threshold={router_threshold}, limit={local_limit}).")

        # ── STEP 6: Trigram Fuzzy Match ────────────────────────────────────
        logger.info("[STEP 6] Executing native pg_trgm fuzzy trigram match...")
        local_results = []
        max_similarity_score = 0.0

        if query and len(query.strip()) > 3:
            try:
                async with pool.acquire() as conn:
                    local_results = await conn.fetch("""
                        SELECT dn.path::text, dn.heading, dn.content,
                               GREATEST(similarity(dn.heading, $2), similarity(dn.content, $2)) AS similarity_score
                        FROM document_nodes dn
                        JOIN generated_artifacts ga ON dn.artifact_id = ga.id
                        WHERE dn.project_id = $1::uuid
                          AND dn.document_id IS NULL
                          AND ga.id IN (
                              SELECT DISTINCT ON (artifact_type) id
                              FROM generated_artifacts
                              WHERE project_id = $1::uuid AND status = 'done' AND is_indexed = true
                              ORDER BY artifact_type, created_at DESC
                          )
                          AND (dn.heading % $2 OR dn.content % $2)
                        ORDER BY similarity_score DESC LIMIT $3
                    """, project_id, query, local_limit)
                logger.info(f"[STEP 6] Trigram query returned {len(local_results)} matching node(s).")
                if local_results:
                    for i, r in enumerate(local_results):
                        logger.info(f"[STEP 6]   [{i+1}] path={r['path']}, "
                                    f"score={float(r['similarity_score'] or 0):.4f}, "
                                    f"heading='{r['heading'][:80] if r['heading'] else 'N/A'}', "
                                    f"content_len={len(r['content'] or '')}")
                else:
                    logger.info("[STEP 6] No nodes matched the trigram threshold — all similarity scores below pg_trgm default.")
            except Exception as e:
                logger.error(f"[STEP 6] Error in local trigram search: {e}")
        else:
            logger.warning(f"[STEP 6] Query too short (len={len(query.strip())}) — trigram search skipped.")

        if local_results:
            max_similarity_score = max(float(r['similarity_score'] or 0.0) for r in local_results)

        # ── STEP 6.5: SEMANTIC ROUTER (High-Speed Concept Routing) ────────
        is_semantic_bypass = False
        
        if (not local_results or max_similarity_score < router_threshold) and query:
            logger.info("=" * 70)
            logger.info("[STEP 6.5] 🧠 SEMANTIC ROUTER TRIGGERED — Syntactic Trigram confidence too low.")
            logger.info(f"[STEP 6.5] Trigram Max Score: {max_similarity_score:.4f} | Confidence Threshold: {router_threshold:.2f}")
            
            # Try Vector Embedding Cosine Similarity via pgvector
            try:
                # 1. Check if we have an active embedding agent configured
                setting = await pool.fetchrow("SELECT value FROM system_settings WHERE key = 'active_embedding_agent_id'")
                has_embedding_agent = setting and setting['value'] != 'none'
                
                if has_embedding_agent:
                    logger.info("[STEP 6.5] [VECTOR] Active Embedding Agent found. Generating query vector...")
                    from src.agents.utils import get_embeddings
                    query_vecs = await get_embeddings([query])
                    
                    if query_vecs and len(query_vecs) > 0:
                        query_vector = query_vecs[0]
                        logger.info(f"[STEP 6.5] [VECTOR] Generated query embedding vector (dimensions: {len(query_vector)}).")

                        # asyncpg cannot serialize a Python list directly as a pgvector column —
                        # it raises "expected str, got list". Convert to the pgvector text format
                        # "[x1,x2,...]" which PostgreSQL's ::vector input function accepts.
                        query_vector_str = "[" + ",".join(str(v) for v in query_vector) + "]"

                        # Fetch from DB using pgvector Cosine Distance operator '<=>'
                        # cosine similarity = 1 - cosine distance
                        # UNION source-doc nodes (document_id IS NOT NULL, artifact_id IS NULL)
                        # so uploaded existing-project docs are also found by vector search.
                        async with pool.acquire() as conn_sub:
                            semantic_rows = await conn_sub.fetch("""
                                SELECT dn.path::text, dn.heading, dn.content,
                                       (1 - (dn.embedding <=> $2::vector)) AS similarity_score
                                FROM document_nodes dn
                                JOIN generated_artifacts ga ON dn.artifact_id = ga.id
                                WHERE dn.project_id = $1::uuid
                                  AND dn.document_id IS NULL
                                  AND ga.id IN (
                                      SELECT DISTINCT ON (artifact_type) id
                                      FROM generated_artifacts
                                      WHERE project_id = $1::uuid AND status = 'done' AND is_indexed = true
                                      ORDER BY artifact_type, created_at DESC
                                  )
                                  AND dn.embedding IS NOT NULL

                                UNION ALL

                                SELECT dn.path::text, dn.heading, dn.content,
                                       (1 - (dn.embedding <=> $2::vector)) AS similarity_score
                                FROM document_nodes dn
                                WHERE dn.project_id = $1::uuid
                                  AND dn.document_id IS NOT NULL
                                  AND dn.artifact_id IS NULL
                                  AND dn.embedding IS NOT NULL

                                ORDER BY similarity_score DESC LIMIT $3
                            """, project_id, query_vector_str, local_limit)
                            
                        if semantic_rows:
                            logger.info(f"[STEP 6.5] [VECTOR] pgvector cosine similarity search returned {len(semantic_rows)} matching node(s):")
                            for idx, r in enumerate(semantic_rows):
                                score = float(r['similarity_score'] or 0.0)
                                logger.info(f"  [{idx+1}] path={r['path']}, cosine_similarity={score:.4f}, heading='{r['heading'][:80]}'")
                                
                            max_sem_score = float(semantic_rows[0]['similarity_score'] or 0.0)
                            # Vector threshold is usually high for strict matching, e.g. 0.70 to 0.78
                            sem_threshold = 0.75
                            logger.info(f"[STEP 6.5] [VECTOR] Cosine max_score={max_sem_score:.4f} vs threshold={sem_threshold:.2f}")
                            
                            if max_sem_score >= sem_threshold:
                                logger.info(">>> [STEP 6.5] [VECTOR] SEMANTIC ROUTE SUCCESS: Vector match above threshold! Bypassing Route B. <<<")
                                local_results = semantic_rows
                                max_similarity_score = max_sem_score
                                is_semantic_bypass = True
                            else:
                                logger.info("[STEP 6.5] [VECTOR] Vector match score too low, continuing to Zero-Shot Router fallback.")
                        else:
                            logger.info("[STEP 6.5] [VECTOR] No nodes have embeddings stored yet. Continuing to Zero-Shot Router fallback.")
                    else:
                        logger.warning("[STEP 6.5] [VECTOR] Query embedding generation returned empty vector.")
                else:
                    logger.info("[STEP 6.5] [VECTOR] Embedding Agent set to 'none'. Skipping pgvector route.")
                    
            except Exception as vec_err:
                logger.error(f"[STEP 6.5] [VECTOR] pgvector routing encountered an error: {vec_err}")
                
            # 2. Fast Zero-Shot Semantic LLM Classifier Router (Fallback / Hybrid Router)
            # If pgvector didn't yield a bypass, run our custom ultra-high-speed semantic route classification!
            if not is_semantic_bypass and unified_map:
                try:
                    logger.info("[STEP 6.5] [ZERO-SHOT] Initiating Zero-Shot Semantic LLM Router...")
                    navigation_agent = await get_agent_for_purpose("navigation")
                    
                    if navigation_agent:
                        from langchain_openai import ChatOpenAI
                        from langchain_core.messages import HumanMessage
                        
                        fast_llm = ChatOpenAI(
                            model=navigation_agent['model'],
                            openai_api_key=navigation_agent['api_key'],
                            openai_api_base=os.getenv("OPENROUTER_BASE_URL"),
                            temperature=0.0,
                            max_retries=1,
                            timeout=8  # Reduced from 10s — zero-shot router must be fast;
                                       # any slower than this means the model is rate-limited
                                       # and we should fall through to Route B immediately.
                        )
                        
                        # Build a highly compact list of routes (candidate paths + headings)
                        candidate_routes = [
                            {"path": n['path'], "heading": n['heading'], "summary": n.get('summary', '')[:120]}
                            for n in unified_map
                        ]
                        
                        zero_shot_prompt = f"""
                        You are an ultra-fast Semantic Routing Gate. Given the user query and list of candidate sections, 
                        select the IDs of the top 3 semantically closest or most relevant sections that should be retrieved.
                        
                        USER QUERY: {query}
                        
                        CANDIDATE SECTIONS:
                        {json.dumps(candidate_routes, indent=2)}
                        
                        CRITICAL CONSTRAINTS:
                        - You must be extremely fast. 
                        - Respond ONLY with a JSON array of the top 3 matching section paths, e.g. ["p_xxx.1.2", "p_xxx.2"].
                        - Do not include any reasoning, thoughts, markdown formatting, or HTML tags. Just the JSON list.
                        """
                        
                        logger.info(f"[STEP 6.5] [ZERO-SHOT] Sending {len(candidate_routes)} candidates to fast router...")
                        start_time = time.time()
                        response = await fast_llm.ainvoke([HumanMessage(content=zero_shot_prompt)])
                        latency = int((time.time() - start_time) * 1000)
                        logger.info(f"[STEP 6.5] [ZERO-SHOT] Fast Router response received in {latency}ms: {response.content.strip()}")
                        
                        # Extract JSON array
                        match = re.search(r'\[\s*".*"\s*\]', response.content, re.DOTALL)
                        if not match:
                            match = re.search(r'\[.*\]', response.content, re.DOTALL)
                            
                        if match:
                            raw_paths = json.loads(match.group())
                            # Strip any " | Title: ..." suffix the LLM may append to paths —
                            # ltree only accepts dot-separated labels; anything after a space
                            # causes a syntax error when cast to ::ltree[].
                            matched_paths = [p.split(" | ")[0].strip() for p in raw_paths if isinstance(p, str)]
                            logger.info(f"[STEP 6.5] [ZERO-SHOT] Semantic Router classified {len(matched_paths)} path(s): {matched_paths}")
                            
                            if matched_paths:
                                # Search BOTH artifact nodes AND source document nodes.
                                # The unified_map includes source doc paths, so the zero-shot
                                # router legitimately returns them. The old query only joined
                                # on generated_artifacts, silently returning 0 rows for any
                                # source path — causing the "Classified paths did not map to
                                # any database records" warning every time.
                                async with pool.acquire() as conn_sub:
                                    semantic_rows = await conn_sub.fetch("""
                                        SELECT dn.path::text, dn.heading, dn.content,
                                               1.0 AS similarity_score
                                        FROM document_nodes dn
                                        WHERE dn.project_id = $1::uuid
                                          AND dn.path = ANY($2::ltree[])
                                          AND (
                                              -- generated artifact nodes (latest per type)
                                              dn.artifact_id = ANY($3::uuid[])
                                              OR
                                              -- uploaded source document nodes
                                              (dn.document_id IS NOT NULL AND dn.artifact_id IS NULL)
                                          )
                                        LIMIT $4
                                    """, project_id, matched_paths, latest_artifact_ids, local_limit)
                                    
                                if semantic_rows:
                                    logger.info(f"[STEP 6.5] [ZERO-SHOT] Bypassed LLM Navigation! Loaded content for classified paths: {[r['path'] for r in semantic_rows]}")
                                    local_results = semantic_rows
                                    max_similarity_score = 1.0 # Force bypass
                                    is_semantic_bypass = True
                                else:
                                    logger.warning("[STEP 6.5] [ZERO-SHOT] Classified paths did not map to any database records.")
                        else:
                            logger.warning("[STEP 6.5] [ZERO-SHOT] Could not parse fast router output to JSON array.")
                    else:
                        logger.warning("[STEP 6.5] [ZERO-SHOT] No active navigation agent configured.")
                except Exception as zero_err:
                    logger.error(f"[STEP 6.5] [ZERO-SHOT] Zero-Shot routing error: {zero_err}")
            
            logger.info(f"[STEP 6.5] Semantic Bypass Status: {is_semantic_bypass}")
            logger.info("=" * 70)

        logger.info(f"[STEP 6] ══ ROUTING DECISION ══ max_score={max_similarity_score:.4f}, "
                    f"threshold={router_threshold:.2f}, "
                    f"RESULT={'BYPASS (Route A)' if max_similarity_score >= router_threshold and local_results else 'LLM NAVIGATE (Route B)'}")

        # ── STEP 7: Routing Gate ───────────────────────────────────────────
        selected_paths = []
        all_content = []

        if max_similarity_score >= router_threshold and local_results:
            # ── ROUTE A: BYPASS LLM ────────────────────────────────────────
            logger.info(">>> ROUTE A: BYPASSING LLM NAVIGATION (High trigram similarity match) <<<")
            logger.info(f"[ROUTE A] Reason: max_score={max_similarity_score:.4f} >= threshold={router_threshold:.2f}")
            selected_paths = [r['path'] for r in local_results]
            logger.info(f"[ROUTE A] Selected {len(selected_paths)} path(s) from trigram results: {selected_paths}")

            try:
                async with pool.acquire() as conn:
                    cohort_rows = await conn.fetch("""
                        SELECT DISTINCT ON (dn.path) dn.path::text, dn.content
                        FROM document_nodes dn
                        JOIN generated_artifacts ga ON dn.artifact_id = ga.id
                        WHERE dn.project_id = $1::uuid
                          AND dn.document_id IS NULL
                          AND ga.id IN (
                              SELECT DISTINCT ON (artifact_type) id
                              FROM generated_artifacts
                              WHERE project_id = $1::uuid AND status = 'done' AND is_indexed = true
                              ORDER BY artifact_type, created_at DESC
                          )
                          AND EXISTS (
                              SELECT 1 FROM unnest($2::ltree[]) p
                              WHERE dn.path @> p OR p @> dn.path
                          )

                        UNION ALL

                        SELECT DISTINCT ON (dn.path) dn.path::text, dn.content
                        FROM document_nodes dn
                        WHERE dn.project_id = $1::uuid
                          AND dn.document_id IS NOT NULL
                          AND dn.artifact_id IS NULL
                          AND EXISTS (
                              SELECT 1 FROM unnest($2::ltree[]) p
                              WHERE dn.path @> p OR p @> dn.path
                          )

                        LIMIT $3
                    """, project_id, selected_paths, local_limit)
                    all_content = [r['content'] for r in cohort_rows]
                    logger.info(f"[ROUTE A] ltree cohort query returned {len(cohort_rows)} node(s) "
                                f"(matched nodes + parents/siblings, includes source-doc nodes).")
                    for r in cohort_rows:
                        logger.info(f"[ROUTE A]   path={r['path']}, content_len={len(r['content'] or '')}")
            except Exception as e:
                logger.error(f"[ROUTE A] Failed to fetch ltree cohort: {e}. "
                             f"Falling back to direct content from trigram results.")
                all_content = [r['content'] for r in local_results]
                logger.info(f"[ROUTE A] Fallback: using {len(all_content)} content block(s) directly from trigram matches.")
        else:
            # ── ROUTE B: LLM NAVIGATION ────────────────────────────────────
            logger.info(">>> ROUTE B: FALLING BACK TO LLM NAVIGATION AGENT (No strong text matches) <<<")
            if not local_results:
                logger.info("[ROUTE B] Reason: trigram query returned 0 results.")
            else:
                logger.info(f"[ROUTE B] Reason: max_score={max_similarity_score:.4f} < threshold={router_threshold:.2f}.")

            agent = await get_agent_for_purpose("navigation")
            is_simple_refinement = state.get("generated_content") and len(manual_notes) < 30

            logger.info(f"[ROUTE B] Navigation agent available: {bool(agent)}, "
                        f"is_simple_refinement={is_simple_refinement} "
                        f"(has_draft={bool(state.get('generated_content'))}, "
                        f"notes_len={len(manual_notes)}), "
                        f"unified_map_size={len(unified_map)}")

            if query and len(query.strip()) > 5 and not is_simple_refinement and agent:
                logger.info(f"[ROUTE B] Invoking hybrid_navigate LLM — query='{query[:100].replace(chr(10), ' ')}...'")
                try:
                    raw_nav_paths = await asyncio.wait_for(
                        hybrid_navigate(query, unified_map, agent, project_id=project_id, trace_id=state.get("trace_id")),
                        timeout=15  # Reduced from 40s — navigation is a routing step, not generation;
                                    # if the model hasn't responded in 15s it's rate-limited and
                                    # we should fall through to raw docs rather than blocking the
                                    # entire pipeline for 40s.
                    )
                    # Strip any " | Title: ..." suffix the LLM may append — ltree cannot
                    # contain spaces or pipes and will raise a syntax error otherwise.
                    selected_paths = [p.split(" | ")[0].strip() for p in raw_nav_paths if isinstance(p, str)]
                    logger.info(f"[ROUTE B] LLM navigation returned {len(selected_paths)} path(s): {selected_paths}")
                except asyncio.TimeoutError:
                    logger.warning("[ROUTE B] Navigation LLM timed out after 15s — selected_paths=[]. "
                                   "Generation will proceed with raw docs only.")
                    selected_paths = []
            else:
                if is_simple_refinement:
                    logger.info("[ROUTE B] Navigation skipped — is_simple_refinement=True "
                                "(draft exists + short notes). Using raw docs only.")
                elif not agent:
                    logger.warning("[ROUTE B] Navigation skipped — no 'navigation' agent configured in DB.")
                elif len(query.strip()) <= 5:
                    logger.warning(f"[ROUTE B] Navigation skipped — query too short (len={len(query.strip())}).")

            if selected_paths:
                async with pool.acquire() as conn:
                    limit = 5 if state.get("generated_content") else 10
                    logger.info(f"[ROUTE B] Fetching content for {len(selected_paths)} LLM-selected path(s) "
                                f"(content limit={limit})...")
                    # Search BOTH generated artifact nodes AND source document nodes.
                    # The LLM navigator works from a unified_map that includes source
                    # paths (document_id IS NOT NULL, artifact_id IS NULL), so selected_paths
                    # can legitimately point to either type.  The old query only joined on
                    # artifact_id = ANY(latest_artifact_ids), which silently returned 0 rows
                    # whenever the LLM picked a source-doc path — causing the WARNING
                    # "[ROUTE B] LLM-selected path(s) had NO matching node in DB".
                    content_rows = await conn.fetch("""
                        SELECT dn.path::text, dn.content
                        FROM document_nodes dn
                        WHERE dn.project_id = $1::uuid
                          AND dn.path = ANY($2::ltree[])
                          AND (
                              -- generated artifact nodes (latest per type)
                              dn.artifact_id = ANY($3::uuid[])
                              OR
                              -- uploaded source document nodes
                              (dn.document_id IS NOT NULL AND dn.artifact_id IS NULL)
                          )
                        LIMIT $4
                    """, project_id, selected_paths[:limit], latest_artifact_ids, limit)
                    all_content = [r['content'] for r in content_rows]
                    logger.info(f"[ROUTE B] DB returned {len(content_rows)} content row(s) "
                                f"for the LLM-selected paths.")
                    for r in content_rows:
                        logger.info(f"[ROUTE B]   path={r['path']}, content_len={len(r['content'] or '')}")
                    if len(content_rows) < len(selected_paths[:limit]):
                        missing = set(selected_paths[:limit]) - {r['path'] for r in content_rows}
                        logger.warning(f"[ROUTE B] {len(missing)} LLM-selected path(s) had NO matching node in DB: {list(missing)}")
            else:
                logger.info("[ROUTE B] No paths selected — all_content will be empty from this route.")

        # ── STEP 8: Raw Source Documents ───────────────────────────────────
        logger.info("[STEP 8] Fetching raw source documents...")
        raw_docs_content = []
        async with pool.acquire() as conn:
            raw_doc_rows = await conn.fetch("""
                SELECT d.name, n.content
                FROM documents d
                JOIN document_nodes n ON n.document_id = d.id
                WHERE d.project_id = $1::uuid
                  AND n.artifact_id IS NULL
                  AND d.name NOT LIKE 'manual_notes_%'
            """, project_id)
            for doc in raw_doc_rows:
                raw_docs_content.append(f"SOURCE DOCUMENT ({doc['name']}):\n{doc['content']}")
            logger.info(f"[STEP 8] DB returned {len(raw_doc_rows)} raw source document node(s).")
            if raw_doc_rows:
                for doc in raw_doc_rows:
                    logger.info(f"[STEP 8]   doc_name='{doc['name']}', content_len={len(doc['content'] or '')}")

        # ── STEP 9: Impact Analysis Context Injection ──────────────────────
        logger.info("[STEP 9] Fetching confirmed impact analysis for context injection...")
        impact_context_block = ""
        try:
            async with pool.acquire() as conn:
                impact_row = await conn.fetchrow("""
                    SELECT impact_results, trigger_type, status, user_decision, created_at
                    FROM regeneration_impact_analysis
                    WHERE project_id = $1::uuid
                      AND status IN ('completed', 'user_confirmed')
                    ORDER BY created_at DESC
                    LIMIT 1
                """, project_id)

            if impact_row:
                raw_results = impact_row['impact_results']
                impact_results = []
                if isinstance(raw_results, str):
                    try:
                        impact_results = json.loads(raw_results)
                    except Exception:
                        impact_results = []
                elif isinstance(raw_results, list):
                    impact_results = raw_results

                if impact_results:
                    lines = [
                        "=== NEW REQUIREMENTS FROM LATEST TRANSCRIPT / UPLOAD (MANDATORY — APPLY ALL) ===",
                        f"Source: {impact_row['trigger_type']} | Decision: {impact_row['user_decision'] or 'auto-applied'}",
                        "",
                    ]
                    for doc_impact in impact_results:
                        affected = doc_impact.get("affected_document", "Document")
                        severity = doc_impact.get("severity", "unknown").upper()
                        summary = doc_impact.get("summary", "")
                        changes = doc_impact.get("major_changes", [])

                        if summary:
                            lines.append(f"[{affected} — {severity} IMPACT] {summary}")

                        for change in changes:
                            section = change.get("section", "")
                            predicted = change.get("predicted_change", "")
                            level = change.get("impact_level", "").upper()
                            if predicted:
                                lines.append(f"  • [{level}] {section}: {predicted}")

                    lines.append("")
                    lines.append("=== END NEW REQUIREMENTS — ALL ITEMS ABOVE MUST BE APPLIED ===")
                    impact_context_block = "\n".join(lines)
                    logger.info(f"[STEP 9] Injected impact analysis: "
                                f"{len(impact_results)} doc type(s), "
                                f"trigger={impact_row['trigger_type']}, "
                                f"decision={impact_row['user_decision']}")
                else:
                    logger.info("[STEP 9] Impact analysis row found but impact_results is empty — skipping.")
            else:
                logger.info("[STEP 9] No confirmed impact analysis found for this project — skipping.")
        except Exception as e:
            logger.warning(f"[STEP 9] Failed to fetch impact analysis context: {e}. Continuing without it.")

        # ── STEP 10: Validation Context Injection (validation-aware regeneration) ──
        # When the user clicks Regenerate on a low-scoring artifact after a validation
        # audit, is_validation_regeneration=True is passed in state. We load the latest
        # validation_result.report for this artifact type, format it as a correction
        # directive, and inject it AFTER the impact block but BEFORE content chunks
        # so the generation LLM knows exactly what issues to fix and what to preserve.
        validation_context_block = ""
        if state.get("is_validation_regeneration"):
            logger.info("[STEP 10] is_validation_regeneration=True — loading validation context...")
            try:
                validation_context = state.get("validation_context")

                # If validation_context not pre-loaded in state, fetch it from DB now
                if not validation_context:
                    async with pool.acquire() as conn:
                        vr_row = await conn.fetchrow(
                            """
                            SELECT vr.report, vr.score
                            FROM validation_results vr
                            JOIN generated_artifacts ga ON vr.artifact_id = ga.id
                            WHERE ga.project_id = $1::uuid
                              AND vr.artifact_type ILIKE $2
                              AND vr.report IS NOT NULL
                            ORDER BY vr.created_at DESC
                            LIMIT 1
                            """,
                            project_id, doc_type
                        )
                    if vr_row:
                        raw_report = vr_row["report"]
                        if isinstance(raw_report, str):
                            try:
                                validation_context = json.loads(raw_report)
                            except Exception:
                                validation_context = None
                        else:
                            validation_context = raw_report
                        logger.info(f"[STEP 10] Loaded validation_result from DB — "
                                    f"score={vr_row['score']}, report_keys={list((validation_context or {}).keys())}")
                    else:
                        logger.info(f"[STEP 10] No validation_result found in DB for "
                                    f"project={project_id}, type={doc_type}. "
                                    "Proceeding without validation context.")

                if validation_context:
                    from src.agents.validation.validation_pipeline import format_validation_context
                    validation_context_block = format_validation_context(validation_context, doc_type)
                    logger.info(f"[STEP 10] Validation context block built — "
                                f"{len(validation_context_block)} chars, "
                                f"injecting into generation context.")
                else:
                    logger.info("[STEP 10] No valid validation_context available — skipping injection.")

            except Exception as e:
                logger.warning(f"[STEP 10] Failed to build validation context: {e}. "
                               "Proceeding as normal regeneration.")
        else:
            logger.info("[STEP 10] is_validation_regeneration=False — skipping validation context injection.")

        # ── STEP 11: Final Assembly ────────────────────────────────────────
        # Order of priority (highest → lowest):
        #   1. Impact analysis block  (mandatory new requirements from transcript)
        #   2. Validation context     (correction directives from audit report)
        #   3. Manual notes           (user's latest instructions)
        #   4. Raw source documents   (uploaded client docs)
        #   5. Retrieved node content (BM25/LLM-selected context chunks)
        manual_notes_header = f"\n--- MANDATORY LATEST REQUIREMENTS ---\n{manual_notes}\n"

        final_instructions = []
        if impact_context_block:
            final_instructions.append(impact_context_block)
        if validation_context_block:
            final_instructions.append(validation_context_block)
        final_instructions.append(manual_notes_header)
        final_instructions.extend(raw_docs_content)
        final_instructions.extend(all_content)

        logger.info("=" * 70)
        logger.info(f"[RETRIEVAL] COMPLETE SUMMARY for doc_type={doc_type}")
        logger.info(f"  Route taken           : {'A — DB Bypass (trigram)' if max_similarity_score >= router_threshold and local_results else 'B — LLM Navigation'}")
        logger.info(f"  Trigram score         : {max_similarity_score:.4f} (threshold={router_threshold:.2f})")
        logger.info(f"  Trigram matches       : {len(local_results)} node(s)")
        logger.info(f"  Paths selected        : {len(selected_paths)} — {selected_paths}")
        logger.info(f"  Content blocks        : {len(all_content)} from route")
        logger.info(f"  Raw source docs       : {len(raw_docs_content)} block(s)")
        logger.info(f"  Impact context        : {'YES — injected' if impact_context_block else 'NO'}")
        logger.info(f"  Validation context    : {'YES — injected (validation regen)' if validation_context_block else 'NO'}")
        logger.info(f"  Manual notes len      : {len(manual_notes)} chars")
        logger.info(f"  Final instructions    : {len(final_instructions)} total block(s) going to generation LLM")
        logger.info("=" * 70)

        return {
            "context_chunks": final_instructions,
            "generated_content": state.get("generated_content"),
            "manual_notes": manual_notes,
            "is_surgical_edit": False,
            "target_paths": []
        }
    except Exception as e:
        logger.error(f"[RETRIEVAL] Unhandled error in retrieval pipeline: {e}", exc_info=True)
        return {"errors": [f"Retrieval failed: {str(e)}"]}
