import os
import json
import logging
import asyncio
import re
import time
from typing import Dict, Any
from src.agents.state import AgentState
from src.database.db import get_pool
from langchain_openai import ChatOpenAI
from langchain_core.messages import HumanMessage

logger = logging.getLogger("onboarding_agents_nodes.critic")

async def critic_node(state: AgentState) -> Dict[str, Any]:
    """
    Automated Validation Loop (Critic Node).
    Enforces multi-document consistency and prevents technical contradictions.
    """
    logger.info(f"--- CRITIC NODE: AUDITING {state['document_type']} ---")
    
    generated_content = state.get("generated_content")
    if not generated_content: return {"errors": ["No content to audit"]}

    # OPTIMIZATION: If user is providing manual notes, they are the 'Auditor'. 
    # Skip the auto-critic to save 15-30s of latency and prevent prompt confusion.
    if state.get("manual_notes"):
        logger.info("Manual notes detected. Skipping Critic Node for faster response.")
        return {"critic_feedback": None}

    try:
        from src.agents.utils import get_agent_for_purpose
        pool = await get_pool()
        
        # 1. Fetch "External Truth" (Other indexed documents)
        async with pool.acquire(timeout=10) as conn:
            rows = await conn.fetch("""
                SELECT hierarchical_map, artifact_type 
                FROM generated_artifacts 
                WHERE project_id = $1::uuid AND artifact_type != $2 AND is_indexed = true
                ORDER BY created_at DESC LIMIT 2
            """, state["project_id"], state["document_type"])
            
        if not rows:
            return {"critic_feedback": None}

        # 2. Reasoning: AI looks for contradictions
        critic_agent = await get_agent_for_purpose("critic")
        if not critic_agent: return {"critic_feedback": None}
        
        llm = ChatOpenAI(
            model=critic_agent['model'],
            openai_api_key=critic_agent['api_key'],
            openai_api_base=os.getenv("OPENROUTER_BASE_URL"),
            temperature=0.1,
            max_retries=1,
            timeout=30 
        )
        
        external_context = ""
        for row in rows:
            hmap = row['hierarchical_map']
            # hierarchical_map is stored as a JSON string in the DB.
            # Slicing a string with [:5] returns the first 5 CHARACTERS (e.g. '[{"pa')
            # not 5 entries — the critic then correctly says "context is incomplete"
            # and always fires a false CONSISTENCY ERROR.
            # Fix: parse to list first, then slice entries.
            if isinstance(hmap, str):
                try:
                    hmap = json.loads(hmap)
                except Exception:
                    hmap = []
            entries = hmap[:5] if isinstance(hmap, list) else []
            external_context += f"\n--- {row['artifact_type']} MAP ---\n{json.dumps(entries)}"
            
        prompt = f"""
        Verify technical consistency of the NEW {state['document_type']} against existing project context.
        
        NEW CONTENT (Sample): {generated_content[:2000]}
        EXISTING CONTEXT: {external_context}
        
        TASK: Identify fatal contradictions ONLY. 
        FORMAT (JSON): {{"is_consistent": bool, "critique": "string or null"}}
        """
        
        from src.agents.utils import invoke_llm_with_retry
        
        try:
            start_time = time.time()
            response = await asyncio.wait_for(
                invoke_llm_with_retry(
                    llm, [HumanMessage(content=prompt)],
                    max_attempts=2,       # Reduced from 4 — critic is a quality gate,
                                          # not a critical path. If it can't respond
                                          # in 2 attempts we skip it rather than
                                          # blocking the pipeline for 2+ minutes.
                    initial_backoff=2.0
                ),
                timeout=40              # Raised from 35s to give both attempts room.
            )
            latency = int((time.time() - start_time) * 1000)
        except Exception as e:
            logger.error(f"Critic invocation failed: {e}")
            return {"critic_feedback": None, "errors": []} 
            
        data = json.loads(re.search(r'\{.*\}', response.content, re.DOTALL).group())

        usage = getattr(response, 'usage_metadata', {})
        p_tokens = usage.get('input_tokens', 0)
        c_tokens = usage.get('output_tokens', 0)

        # Log to Observability
        from src.agents.utils import log_ai_interaction
        await log_ai_interaction(
            trace_id=state.get("trace_id"),
            project_id=state.get("project_id"),
            agent_name=critic_agent['name'],
            model=critic_agent['model'],
            purpose='evaluation',
            input_text=prompt,
            output_text=response.content,
            raw_response=response,
            prompt_tokens=p_tokens,
            completion_tokens=c_tokens,
            latency_ms=latency,
            status='success',
            user_id=state.get("user_id")
        )
        
        if not data.get('is_consistent') and data.get('critique'):
            logger.warning(f"CRITIC DETECTED ISSUE: {data.get('critique')}")
            return {
                "errors": ["CONSISTENCY ERROR"],
                "critic_feedback": data.get('critique'),
                "retry_count": state.get("retry_count", 0) + 1
            }
            
        return {"critic_feedback": None, "errors": []}
        
    except Exception as e:
        logger.error(f"Critic node error: {e}")
        return {"errors": []} 
