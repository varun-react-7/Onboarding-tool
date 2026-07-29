import os
import json
import logging
from datetime import datetime
import asyncio
from typing import Dict, Any
from src.agents.state import AgentState
from src.database.db import get_pool, query_one, get_record_by_id
from langchain_openai import ChatOpenAI
from langchain_core.messages import SystemMessage, HumanMessage

logger = logging.getLogger("onboarding_agents_nodes.generation")

async def generate_document_node(state: AgentState) -> Dict[str, Any]:
    """Generates the document using dynamic configurations from the UI-managed templates."""
    logger.info(f"--- GENERATING {state['document_type']} (DYNAMIC) ---")
    
    try:
        # 1. Fetch Dynamic Configuration (Agent & Template)
        pool = await get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow("SELECT * FROM document_templates WHERE name ILIKE $1", state["document_type"])
            template = dict(row) if row else None
        
        if not template:
            return {"errors": [f"Generation Config for '{state['document_type']}' not found."]}

        agent_id = template.get("agent_id")
        agent_raw = await get_record_by_id("ai_agents", str(agent_id)) if agent_id else None
        agent = dict(agent_raw) if agent_raw else None
        
        if not agent or not agent.get("api_key"):
            return {"errors": [f"No AI Agent assigned to '{state['document_type']}'."]}

        api_key = agent.get("api_key", "").strip()
        model = agent.get("model", "").strip()
        system_prompt_base = template.get("prompt", "")
        user_message = "" # Safety initialization

        # 2. Setup LLM
        # OPTIMIZATION: Increased timeout to 900s for large document generation
        llm = ChatOpenAI(
            model=model,
            openai_api_key=api_key,
            openai_api_base=os.getenv("OPENROUTER_BASE_URL"),
            max_retries=0,  # Disable SDK-internal retries — invoke_llm_with_retry handles
                            # all retry logic with proper Retry-After header parsing.
                            # SDK retries fight our backoff and double the wait time.
            timeout=300,    # 5-min per-attempt timeout. invoke_llm_with_retry will retry
                            # up to 5 times, so worst case is still well under 30 min.
            default_headers={
                "HTTP-Referer": "https://github.com/Solution-squares/client-onboarding",
                "X-Title": "Client Onboarding Tool",
            }
        )

        # 2b. Setup Fast LLM for surgical keyword extraction (using configured extraction agent)
        from src.agents.utils import get_agent_for_purpose
        fast_agent = await get_agent_for_purpose("extraction")
        
        fast_llm = ChatOpenAI(
            model=fast_agent.get("model", model),
            openai_api_key=fast_agent.get("api_key", api_key),
            openai_api_base=os.getenv("OPENROUTER_BASE_URL"),
            max_retries=1,
            timeout=20,
            default_headers={
                "HTTP-Referer": "https://github.com/Solution-squares/client-onboarding",
                "X-Title": "Client Onboarding Tool (Fast Task)",
            }
        )

        # 3. Construct Message Chain
        instruction_chunks = state.get("context_chunks", [])
        instruction_str = "\n".join(instruction_chunks)

        # ── Extract impact analysis block from context_chunks ──────────────
        # The retrieval node injects the impact analysis as the FIRST chunk
        # (prefixed with '=== NEW REQUIREMENTS FROM LATEST TRANSCRIPT'). We
        # pull it out here so refinement-mode prompts can also receive it,
        # not just fresh-generation mode.
        impact_context_block = ""
        for chunk in instruction_chunks:
            if chunk.startswith("=== NEW REQUIREMENTS FROM LATEST TRANSCRIPT"):
                impact_context_block = chunk
                break
        if impact_context_block:
            logger.info(f"[GENERATION] Impact analysis context found in chunks "
                        f"({len(impact_context_block)} chars) — will inject into all prompt modes.")
        else:
            logger.info("[GENERATION] No impact analysis context in chunks — standard generation.")
        
        # Enhanced Accuracy: Fetch the project map to give the AI a "Bird's Eye View"
        # OPTIMIZATION: Limit to the 5 most recent artifacts to prevent context bloat and speed up generation.
        async with pool.acquire(timeout=10) as conn:
            map_rows = await conn.fetch("""
                SELECT a.artifact_type, n.heading, n.summary 
                FROM document_nodes n
                JOIN (
                    SELECT id, artifact_type FROM generated_artifacts 
                    WHERE project_id = $1::uuid 
                    ORDER BY created_at DESC LIMIT 5
                ) a ON n.artifact_id = a.id
                ORDER BY n.path ASC
            """, state["project_id"])
        
        project_map_str = "\n".join([f"[{r['artifact_type']}] {r['heading']}: {r['summary']}" for r in map_rows])
        
        async with pool.acquire(timeout=10) as conn:
            count = await conn.fetchval(
                "SELECT count(*) FROM generated_artifacts WHERE project_id = $1::uuid AND artifact_type ILIKE $2",
                state["project_id"], state["document_type"]
            )
        
        version = f"1.{count}" if count > 0 else "1.0"
        current_date = datetime.now().strftime("%Y-%m-%d")

        # 4. Construct Prompt
        manual_notes = state.get("manual_notes") or ""
        timestamp = datetime.now().strftime("%H:%M:%S")
        
        doc_type_code = state.get("document_type") or template.get("name") or "Document"
        doc_type_full = (template.get("description") or f"{doc_type_code} Document").strip()
        
        # Triple-Layer System Prompt (MERGED with Template/Persona)
        prompt_record = await query_one("SELECT prompt FROM public.system_prompts WHERE purpose = 'base_wrapper'")
        prompt_template = prompt_record['prompt'] if prompt_record else """
        SYSTEM TIME: {timestamp}
        ROLE: You are the Lead Business Analyst. Your mission is to generate a {document_type_full} ({document_type}) that satisfies all STAKEHOLDER DIRECTIVES.

        --- [STAKEHOLDER DIRECTIVES] (ABSOLUTE PRIORITY) ---
        YOU MUST IMPLEMENT EVERY WORD BELOW:
        [START_DIRECTIVES]
        {manual_notes}
        [END_DIRECTIVES]

        --- CRITICAL RULES ---
        1. NO REFUSALS: Do NOT claim a command was not 'issued' if it appears between the [START_DIRECTIVES] and [END_DIRECTIVES] tags.
        2. UNIVERSAL ENFORCEMENT: If the directives request ANY change, addition, or removal (e.g., new features, security rules, color themes, or third-party integrations), you MUST implement it. If it doesn't fit a standard section, create a NEW ## section for it.
        3. NO CHECKLISTS: Output ONLY the Markdown document. No audit logs or '✅' status marks.
        """

        layer_instructions = prompt_template.format(
            timestamp=timestamp,
            manual_notes=manual_notes if manual_notes else 'None provided.',
            document_type=doc_type_code,
            document_type_full=doc_type_full
        )
        
        # Append the base persona if it was set (e.g. for BRD) or use the template prompt
        system_prompt_base = layer_instructions + "--- TEMPLATE FOUNDATION ---\n" + (system_prompt_base if system_prompt_base else template.get('prompt', f'Professional {doc_type_code} structure.'))

        if state.get("generated_content"):
            # REFINEMENT MODE: SURGICAL SECTION-BASED EDITING
            from src.agents.utils import extract_keywords_from_notes
            
            # 1. Identify Target Keywords & Sections using FAST LLM
            is_draft_corrupted = state["generated_content"].strip().startswith("[") and "\"path\":" in state["generated_content"]
            
            extraction = await extract_keywords_from_notes(manual_notes, fast_llm, project_id=state.get("project_id"), trace_id=state.get("trace_id"))
            keywords = extraction.get("keywords", [])
            headers = extraction.get("headers", [])
            target_nodes = []
            
            # Force Whole Document Mode if draft is corrupted or notes request global changes (styling/colors/themes)
            global_styling_words = ["color", "theme", "primary", "palette", "font", "css", "layout", "branding", "style", "design", "yellow", "red", "blue", "green"]
            is_global_change = any(word in manual_notes.lower() for word in global_styling_words)
            
            if is_draft_corrupted or is_global_change or impact_context_block:
                if impact_context_block and not is_draft_corrupted and not is_global_change:
                    logger.info("Impact analysis context present — forcing WHOLE DOCUMENT MODE to apply all new requirements.")
                elif is_global_change:
                    logger.info("Global styling/theme change detected in manual notes. Forcing WHOLE DOCUMENT MODE.")
                else:
                    logger.warning("Draft is corrupted JSON. Forcing WHOLE DOCUMENT MODE to recover.")
                search_terms = [] # Disable surgical search
            else:
                # IMPROVEMENT: Split keywords into individual words to handle typos/variations (Fuzzy-ish)
                search_words = []
                for kw in keywords:
                    search_words.extend([w.strip() for w in kw.split() if len(w.strip()) >= 3])
                search_terms = list(set(search_words + headers))
            if search_terms:
                    async with pool.acquire(timeout=10) as conn:
                        target_nodes = await conn.fetch("""
                            SELECT dn.id, dn.path, dn.heading, dn.content
                            FROM document_nodes dn
                            WHERE dn.project_id = $1::uuid
                              AND dn.artifact_id = (
                                  SELECT id FROM generated_artifacts
                                  WHERE project_id = $1::uuid AND artifact_type ILIKE $2
                                    AND status = 'done' AND is_indexed = true
                                  ORDER BY created_at DESC LIMIT 1
                              )
                              AND (dn.content ~* $3 OR dn.heading ~* $3)
                        """, state["project_id"], state["document_type"], "|".join(search_terms))

            # SURGICAL MODE ENABLED
            if target_nodes and len(target_nodes) < 25: 
                logger.info(f"SURGICAL MODE: Targeting {len(target_nodes)} sections for terms: {search_terms}")
                
                sections_text = "\n\n".join([f"--- SECTION: {n['heading']} (PATH: {n['path']}) ---\n{n['content']}" for n in target_nodes])
                
                prompt_record = await query_one("SELECT prompt FROM public.system_prompts WHERE purpose = 'surgical_edit'")
                prompt_template = prompt_record['prompt'] if prompt_record else """--- ROLE --- You are an Expert Business Analyst and Editor. Your mission is to surgically implement STAKEHOLDER DIRECTIVES while PRESERVING all existing functionality. --- STAKEHOLDER DIRECTIVES --- {manual_notes} --- TARGET SECTIONS --- {sections_text} --- CRITICAL INSTRUCTIONS --- 1. RETAIN all features in provided sections. 2. INTEGRATE new requirements. 3. RETURN JSON ARRAY of updates."""

                # Append impact block to surgical prompt if present
                impact_suffix = (
                    f"\n\n--- NEW REQUIREMENTS FROM TRANSCRIPT (APPLY THESE TOO) ---\n{impact_context_block}\n"
                    if impact_context_block else ""
                )
                user_message = prompt_template.format(
                    project_map_str=project_map_str,
                    manual_notes=manual_notes,
                    sections_text=sections_text
                ) + impact_suffix
                
                # Special flag for save node
                state["is_surgical_edit"] = True
                state["target_paths"] = [n['path'] for n in target_nodes]
            else:
                # FALLBACK: WHOLE DOCUMENT MODE (For global/complex changes)
                logger.info("WHOLE DOCUMENT MODE: Falling back due to complex/global request.")
                prompt_record = await query_one("SELECT prompt FROM public.system_prompts WHERE purpose = 'whole_document'")
                
                # Build the impact block string (empty string if no impact analysis exists)
                impact_block_str = (
                    f"--- NEW REQUIREMENTS FROM TRANSCRIPT (MANDATORY — APPLY ALL) ---\n{impact_context_block}"
                    if impact_context_block else ""
                )

                if prompt_record and prompt_record['prompt']:
                    # DB-stored template: safely inject impact block and current variables.
                    # Use safe_format to avoid KeyError on templates that don't have {impact_block}.
                    raw_tpl = prompt_record['prompt']
                    # Replace known placeholders; append impact block at end if not in template
                    user_message = raw_tpl.replace("{generated_content}", state['generated_content']) \
                                          .replace("{manual_notes}", manual_notes) \
                                          .replace("{impact_block}", impact_block_str)
                    # If the DB template doesn't contain {impact_block} placeholder,
                    # append the impact block explicitly so it's never silently dropped.
                    if impact_block_str and "{impact_block}" not in raw_tpl:
                        user_message += f"\n\n{impact_block_str}"
                else:
                    # Hardcoded fallback template (includes {impact_block})
                    fallback_tpl = """--- ROLE --- You are an Expert Business Analyst and Analyst. Your mission is to update the document while ensuring NO LOSS of existing features unless explicitly requested. --- CURRENT DRAFT --- {generated_content} --- TASK: UPDATE DRAFT --- !!! [STAKEHOLDER DIRECTIVES] !!! {manual_notes} {impact_block} --- CRITICAL INSTRUCTIONS --- 1. RETAIN all features from CURRENT DRAFT. 2. INTEGRATE new requirements. 3. RETURN FULL MARKDOWN."""
                    user_message = fallback_tpl.format(
                        generated_content=state['generated_content'],
                        manual_notes=manual_notes,
                        impact_block=impact_block_str
                    )
        else:
            # FRESH GENERATION MODE: EXECUTIVE ANALYST
            prompt_record = await query_one("SELECT prompt FROM public.system_prompts WHERE purpose = 'fresh_generation'")
            prompt_template = prompt_record['prompt'] if prompt_record else """
            DATE: {current_date} | VERSION: {version} | ID: {random_id}

            --- TARGETED CONTEXT (SOURCE DATA) ---
            {instruction_str}

            !!! [STAKEHOLDER DIRECTIVES - MUST APPLY] !!!
            {manual_notes}

            TASK: Generate a professional {document_type_full} ({document_type}).
            """
            
            user_message = prompt_template.format(
                current_date=current_date,
                version=version,
                random_id=os.urandom(4).hex(),
                instruction_str=instruction_str,
                manual_notes=manual_notes,
                document_type=doc_type_code,
                document_type_full=doc_type_full
            )
        
        # 5. Invoke LLM
        logger.info(f"Calling OpenRouter with model '{model}'...")
        if not state.get("generated_content") and len(instruction_str.strip()) < 50:
            system_prompt_base += "\n\nBOOTSTRAP MODE: If the source data is sparse, generate a comprehensive professional draft based on the Project Name/Description. Your output MUST BE the document itself."

        llm.temperature = 0.1 # Ensure high precision
        
        messages = [SystemMessage(content=system_prompt_base), HumanMessage(content=user_message)]
        
        from src.agents.utils import invoke_llm_with_retry
        
        try:
            response = await asyncio.wait_for(
                invoke_llm_with_retry(llm, messages, max_attempts=5, initial_backoff=2.0),
                timeout=600  # 10-min hard ceiling on total generation including all retries.
                             # 5 attempts × 300s per attempt = 1500s theoretical max, but
                             # the 429 Retry-After is typically 25–60s so real-world retries
                             # take 60–120s total. 600s gives 5+ retries with room to spare.
            )
        except asyncio.TimeoutError:
            logger.error(f"CRITICAL TIMEOUT: AI Model '{model}' failed to respond within 600s.")
            return {"errors": [f"The AI model '{model}' timed out. Please try again or use a faster model."]}
        except Exception as e:
            logger.error(f"LLM INVOCATION ERROR: {e}")
            from src.agents.utils import log_ai_interaction
            await log_ai_interaction(
                trace_id=state.get("trace_id"),
                project_id=state.get("project_id"),
                agent_name=agent['name'],
                model=model,
                purpose='generation',
                input_text=user_message,
                status='error',
                error_message=f"LLM Invoke Failed: {str(e)}",
                user_id=state.get("user_id")
            )
            return {"errors": [f"AI Generation timed out or failed: {str(e)}"]}
            
        content = response.content
        if content:
            content = content.strip()
            
        if not content or len(content) == 0:
            logger.error(f"CRITICAL: AI Model '{model}' returned empty content.")
            from src.agents.utils import log_ai_interaction
            await log_ai_interaction(
                trace_id=state.get("trace_id"),
                project_id=state.get("project_id"),
                agent_name=agent['name'],
                model=model,
                purpose='generation',
                input_text=user_message,
                status='error',
                error_message="Empty response from model",
                user_id=state.get("user_id")
            )
            return {"errors": [f"The AI model '{model}' returned an empty response. Please check your OpenRouter credits or try a different agent."]}

        meta = response.response_metadata
        usage = meta.get("token_usage") or meta.get("usage") or {}
        p_tokens = usage.get("prompt_tokens", 0)
        c_tokens = usage.get("completion_tokens", 0)

        # Log to Observability
        from src.agents.utils import log_ai_interaction
        await log_ai_interaction(
            trace_id=state.get("trace_id"),
            project_id=state.get("project_id"),
            agent_name=agent['name'],
            model=model,
            purpose='generation',
            input_text=user_message,
            output_text=content,
            raw_response=response.content,
            prompt_tokens=p_tokens,
            completion_tokens=c_tokens,
            status='success',
            user_id=state.get("user_id")
        )
        
        logger.info(f"SUCCESS: Generated {len(content)} characters for {state['document_type']}.")
        
        return {
            "generated_content": content, 
            "tokens_used": usage.get("total_tokens", 0),
            "prompt_tokens": usage.get("prompt_tokens", 0),
            "completion_tokens": usage.get("completion_tokens", 0),
            "agent_id": agent_id,
            "model": model,
            "manual_notes": manual_notes,
            "is_surgical_edit": state.get("is_surgical_edit", False),
            "target_paths": state.get("target_paths", []),
            "errors": [] 
        }

    except Exception as e:
        logger.error(f"Error in dynamic generation node: {e}")
        return {"errors": [f"Generation failed: {str(e)}"]}
