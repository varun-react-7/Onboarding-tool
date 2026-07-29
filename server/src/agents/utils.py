import os
import re
import json
import uuid
import time
import asyncio
import logging
from typing import List, Any, Dict, Optional, Tuple
from openai import AsyncOpenAI
from src.database.db import execute, query_one, get_record_by_id, get_records
from src.utils.observability import extract_token_usage

logger = logging.getLogger("onboarding_agents_utils")

async def invoke_llm_with_retry(llm: Any, messages: List[Any], max_attempts: int = 5, initial_backoff: float = 2.0) -> Any:
    """
    Invokes an LLM with automatic exponential backoff retry on transient API rate-limits and timeouts.
    Includes randomized jitter to prevent thundering herd problems.

    ROOT CAUSE FIX: OpenRouter free-tier models return a Retry-After header (25-27 seconds).
    The old code used exponential backoff starting at 2s (2→4→8s), which retried WAY too early,
    hit the rate limit again on every attempt, exhausted all retries, and failed.
    Now we parse retry_after_seconds directly from the error metadata and honor it.
    """
    import random
    import re as _re
    backoff = initial_backoff
    last_exception = None

    for attempt in range(1, max_attempts + 1):
        try:
            return await llm.ainvoke(messages)
        except Exception as e:
            last_exception = e
            err_msg = str(e).lower()
            err_str = str(e)

            # Check if this is a transient network drop, rate limit, or server issue.
            # CRITICAL: free-tier OpenRouter models sometimes return a malformed HTTP
            # response body (e.g. '\r\n  "summary"' or '\r\n  "tags"') instead of a
            # proper JSON completion.  The LangChain/OpenAI SDK wraps this as a raised
            # exception — NOT as response.content — so it bypasses all our JSON-parsing
            # fallbacks in summarize_and_tag_node and propagates as an unhandled error.
            # Detecting these truncated-body patterns here and treating them as transient
            # means they get retried with backoff exactly like 429s.
            is_truncated_body = any(
                pattern in err_str
                for pattern in ['"summary"', '"tags"', "\r\n  \"", "\\r\\n"]
            )
            is_transient = is_truncated_body or any(term in err_msg for term in [
                "429", "rate_limit", "rate limit", "timeout", "time out", "500", "503", "gateway", "overloaded",
                "provider returned error", "temporarily rate-limited", "please retry shortly"
            ])

            if not is_transient or attempt == max_attempts:
                # If it's a structural error (invalid key, bad format, etc.) or we've hit max retries, fail immediately
                logger.error(f"LLM Invocation critical failure (attempt {attempt}/{max_attempts}): {e}")
                raise e

            if is_truncated_body:
                logger.warning(
                    f"LLM returned truncated/malformed body (attempt {attempt}/{max_attempts}) — "
                    f"treating as transient and retrying. Preview: {err_str[:80]!r}"
                )

            # ── Honor Retry-After from OpenRouter 429 responses ──────────────────
            # OpenRouter includes retry_after_seconds in the error metadata.
            # Parsing it directly is critical — free-tier models enforce 25-27s cooldowns
            # but exponential backoff (2→4→8s) retries far too soon and always fails.
            retry_after = None
            try:
                # Try to extract retry_after_seconds_raw (float) from the error string
                ra_match = _re.search(r"'retry_after_seconds_raw':\s*([\d.]+)", err_str)
                if not ra_match:
                    ra_match = _re.search(r"'retry_after_seconds':\s*(\d+)", err_str)
                if ra_match:
                    retry_after = float(ra_match.group(1))
            except Exception:
                pass

            # Use the larger of: Retry-After header (with 5s buffer) vs exponential backoff.
            # CRITICAL: truncated-body errors (is_truncated_body) are NOT rate limits — the
            # model returned garbage immediately (0ms latency).  Using 30-60s+ backoff for
            # these wastes time.  Cap them at 10s so retries are fast.  Only use long
            # Retry-After waits for true 429 responses that include that header.
            if retry_after and retry_after > 0:
                sleep_time = retry_after + 5.0 + random.random() * 3.0  # buffer + jitter
            elif is_truncated_body:
                # Model returned garbage immediately — short retry, not a rate-limit wait
                sleep_time = min(backoff, 10.0) * (1 + random.random() * 0.2)
            else:
                sleep_time = backoff * (1 + random.random() * 0.2)

            logger.warning(
                f"LLM transient failure (attempt {attempt}/{max_attempts}): {e}. "
                f"Retrying in {sleep_time:.1f}s "
                f"({'Retry-After header' if retry_after else 'exponential backoff'})..."
            )
            await asyncio.sleep(sleep_time)
            backoff *= 2  # Double the backoff window for next attempt if no Retry-After

    raise last_exception

async def get_embeddings(texts: List[str]) -> List[List[float]]:
    """
    Generates embeddings for a list of texts using the dynamically configured 
    Embedding Agent from the system settings.
    """
    from src.database.db import query_one, get_record_by_id
    
    # 1. Fetch the ID of the active embedding agent
    setting = await query_one("SELECT value FROM system_settings WHERE key = 'active_embedding_agent_id'")
    agent_id = setting['value'] if setting and setting['value'] != 'none' else None
    
    # 2. Fetch the Agent details
    agent_raw = await get_record_by_id("ai_agents", agent_id) if agent_id else None
    agent = dict(agent_raw) if agent_raw else None
    
    if not agent:
        raise Exception("No active Embedding Agent configured. Please set one up in the 'Generation Config' menu.")

    api_key = agent.get("api_key", "").strip()
    model = agent.get("model", "").strip()

    if not api_key:
        raise Exception("No API key found for Embedding Agent. Please configure it in the UI.")

    client = AsyncOpenAI(
        api_key=api_key,
        base_url=os.getenv("OPENROUTER_BASE_URL")
    )

    try:
        response = await client.embeddings.create(
            input=texts,
            model=model,
            dimensions=1536  # Force 1536 dimensions (supported by modern models like text-embedding-3-small)
        )
        return [data.embedding[:1536] for data in response.data]
    except Exception as e:
        logger.error(f"Error generating embeddings via dynamic agent ({model}): {e}")
        raise e

async def log_ai_interaction(
    trace_id: str,
    project_id: str,
    agent_name: str,
    model: str,
    purpose: str,
    input_text: str,
    output_text: str = None,
    raw_response: Any = None,
    prompt_tokens: int = 0,
    completion_tokens: int = 0,
    latency_ms: int = 0,
    status: str = 'success',
    error_message: str = None,
    user_id: str = None
):
    """Logs AI interactions to structured JSON logs for Grafana Loki observability."""
    from src.utils.observability import log_ai_pipeline
    from src.database.db import get_pool
    
    # ── Token extraction — use unified extractor if caller passed 0s but has a raw_response ──
    # This ensures we never silently log 0 tokens when the provider returned real usage data.
    if (prompt_tokens == 0 and completion_tokens == 0) and raw_response is not None:
        extracted = extract_token_usage(raw_response)
        prompt_tokens = extracted["prompt_tokens"]
        completion_tokens = extracted["completion_tokens"]

    # Advanced AI Observability metrics extraction
    hallucination_score = 0.0
    failed_tool_calls = 0
    error_type = None
    timeout_rate = 0.0
    
    if status == 'error':
        error_type = "API Error" if "api" in (error_message or "").lower() else "Agent Execution Error"
        if "timeout" in (error_message or "").lower():
            timeout_rate = 1.0
            error_type = "Timeout"
    
    # Try to extract tool calls or exceptions from raw_response if present
    tool_calls_extracted = []
    if raw_response:
        try:
            if hasattr(raw_response, 'tool_calls'):
                tool_calls_extracted = [str(tc) for tc in raw_response.tool_calls]
            elif isinstance(raw_response, dict) and 'tool_calls' in raw_response:
                tool_calls_extracted = raw_response['tool_calls']
        except Exception:
            pass

    # Resolve user email from user_id dynamically
    user_email = "system_pipeline@agency.com"
    if user_id:
        try:
            pool = await get_pool()
            async with pool.acquire() as conn:
                u_row = await conn.fetchrow("SELECT email FROM users WHERE id = $1::uuid", user_id)
                if u_row:
                    user_email = u_row["email"]
        except Exception as e:
            logger.warning(f"Failed to fetch user email in log_ai_interaction: {e}")

    # Fetch cost settings dynamically from Postgres for the agent
    cost = 0.0
    if agent_name or model:
        try:
            from src.database.db import query_one
            agent_row = None
            if agent_name:
                agent_row = await query_one(
                    "SELECT input_token_cost_per_million, output_token_cost_per_million FROM ai_agents WHERE name = $1 AND is_active = true",
                    agent_name
                )
            if not agent_row and model:
                agent_row = await query_one(
                    "SELECT input_token_cost_per_million, output_token_cost_per_million FROM ai_agents WHERE model = $1 AND is_active = true",
                    model
                )
            if agent_row:
                input_cost_per_m = float(agent_row.get('input_token_cost_per_million') or 0.0)
                output_cost_per_m = float(agent_row.get('output_token_cost_per_million') or 0.0)
                cost = (prompt_tokens * input_cost_per_m / 1000000.0) + (completion_tokens * output_cost_per_m / 1000000.0)
        except Exception as e:
            logger.error(f"Error calculating agent cost from DB: {e}")

    # Log to Loki
    log_ai_pipeline(
        trace_id=str(trace_id) if trace_id else "",
        agent_name=agent_name or "Unknown Agent",
        model_used=model or "Unknown Model",
        purpose=purpose or "general",
        prompt_version="1.0",
        input_text=input_text or "",
        output_text=output_text,
        raw_response=raw_response,
        prompt_tokens=prompt_tokens or 0,
        completion_tokens=completion_tokens or 0,
        latency_ms=float(latency_ms),
        response_status=status or 'success',
        retry_count=0,
        error_type=error_type,
        cost=cost,
        tool_calls=tool_calls_extracted,
        agent_communication=f"Message from {agent_name} in {purpose} flow",
        task_flow=f"Step in {purpose} process",
        vector_db_usage="Querying vector DB for RAG" if purpose == "navigation" else "None",
        hallucination_score=hallucination_score,
        failed_tool_calls=failed_tool_calls,
        timeout_rate=timeout_rate,
        user_corrections=None,
        project_id=str(project_id) if project_id else None,
        user_email=user_email
    )

async def get_agent_for_purpose(purpose: str) -> Dict[str, Any]:
    """Retrieves the model/API details for a specific agent purpose from system_settings."""
    key = f"active_{purpose}_agent_id"
    setting = await query_one("SELECT value FROM system_settings WHERE key = $1", key)
    agent_id = setting['value'] if setting and setting['value'] != 'none' else None
    
    if not agent_id:
        # Fallback to general agent
        setting = await query_one("SELECT value FROM system_settings WHERE key = 'active_agent_id'")
        agent_id = setting['value'] if setting and setting['value'] != 'none' else None
        
    if not agent_id:
        raise Exception(f"No active AI Agent configured for purpose '{purpose}'. Please configure one in Generation Config.")
        
    agent = await get_record_by_id("ai_agents", agent_id)
    if not agent:
        raise Exception(f"AI Agent id={agent_id} (assigned to purpose '{purpose}') not found in ai_agents table. Please verify Generation Config.")
    return dict(agent)

def parse_markdown_to_nodes(markdown_text: str, project_id: str) -> List[Dict[str, Any]]:
    """
    Parses Markdown into a hierarchical list of nodes suitable for Postgres ltree.
    Format: p_{project_id}.{index}.{index}...

    FIX: The previous implementation silently dropped the last node's heading from
    its content string when the section had no body lines (pure heading).  This caused
    the `< 100 chars` guard in summarize_and_tag_node to skip those nodes, leaving
    summary and feature_tags empty.  Now every node's content always begins with the
    Markdown heading line so the LLM has something meaningful to work with.
    """
    lines = markdown_text.split('\n')
    nodes = []
    
    # Root Label (Postgres ltree safe)
    root_label = f"p_{str(project_id).replace('-', '_')}"
    
    # Track counters for each level to build ltree paths (e.g. 1.1, 1.2)
    level_counters = [0] * 10 
    current_level = 0
    current_heading = "Introduction"
    current_content = []
    
    # Initial path
    path_stack = [root_label]
    
    def finalize_node():
        nonlocal current_content
        if nodes or current_content or current_heading != "Introduction":
            content_str = '\n'.join(current_content).strip()

            # FIX: Always prepend the Markdown heading so the node content is never
            # empty even when a section has no body lines.  This prevents the
            # `len(content) < 100` early-return in summarize_and_tag_node from
            # silently skipping the node and leaving feature_tags as [].
            heading_line = ('#' * current_level + ' ' + current_heading).strip() if current_level > 0 else current_heading
            if not content_str:
                content_str = heading_line
            elif not content_str.startswith('#'):
                content_str = heading_line + '\n' + content_str

            path = ".".join(path_stack)
            nodes.append({
                "path": path,
                "level": current_level,
                "heading": current_heading,
                "content": content_str,
            })
        current_content = []

    for line in lines:
        match = re.match(r'^(#+)\s+(.*)', line)
        if match:
            finalize_node()
            
            new_level = len(match.group(1))
            new_heading = match.group(2).strip()
            
            # Update counters
            if new_level > current_level:
                level_counters[new_level] = 1
            else:
                level_counters[new_level] += 1
                for i in range(new_level + 1, 10): level_counters[i] = 0
            
            current_level = new_level
            current_heading = new_heading
            path_stack = [root_label] + [str(level_counters[i]) for i in range(1, new_level + 1)]
        else:
            current_content.append(line)
            
    finalize_node()
    return nodes

def get_node_by_path(nodes: List[Dict[str, Any]], path: str) -> Optional[Dict[str, Any]]:
    for node in nodes:
        if node['path'] == path:
            return node
    return None

def find_children(nodes: List[Dict[str, Any]], parent_path: str) -> List[Dict[str, Any]]:
    return [n for n in nodes if n['path'].startswith(parent_path + '.') and n['path'].count('.') == parent_path.count('.') + 1]

async def summarize_and_tag_node(node: Dict[str, Any], agent: Dict[str, Any], llm: Optional[Any] = None, project_id: str = None, trace_id: str = None, init_backoff: float = 8.0) -> Tuple[str, List[str]]:
    """
    Generates a navigational summary and extracts feature tags for a node.
    Enforces 'Preservation-First' logic to avoid feature erosion.

    FIX: The previous 100-char guard returned ("", []) for short nodes, causing
    feature_tags to be stored as an empty list.  Now short nodes receive a minimal
    summary derived directly from their heading so feature_tags are always populated.
    """
    from langchain_openai import ChatOpenAI
    from langchain_core.messages import SystemMessage, HumanMessage

    # FIX: replaced the hard early-return for short content.
    # Short nodes (pure headings, one-liners) still get tagged — the LLM can
    # always extract at least the heading itself as a feature tag.
    MIN_CONTENT_LEN = 30  # Only skip truly empty/whitespace nodes
    if len(node['content'].strip()) < MIN_CONTENT_LEN:
        # Derive a minimal tag from the heading itself so feature_tags is never []
        minimal_tag = node['heading'].strip()
        return node['heading'], [minimal_tag] if minimal_tag else []

    if not llm:
        llm = ChatOpenAI(
            model=agent['model'],
            openai_api_key=agent['api_key'],
            openai_api_base=os.getenv("OPENROUTER_BASE_URL"),
            temperature=0.1,
            max_retries=0,  # Disable SDK internal retries — our invoke_llm_with_retry honors Retry-After
            timeout=60
        )
    
    # Fetch Dynamic System Prompt
    prompt_record = await query_one("SELECT prompt FROM public.system_prompts WHERE purpose = 'indexing'")
    
    # ── Plain-text output format (NOT JSON) ──────────────────────────────────
    # CRITICAL: OpenRouter free/low-tier models (GPT-4o-mini, Mistral, Gemini)
    # frequently return truncated JSON bodies like '\r\n  "summary"' when under
    # rate pressure — the first key is output, then the connection is cut.
    # Plain-text format is never truncated this way because there is no JSON
    # structure to corrupt.  We parse SUMMARY:/TAGS: lines with a simple regex.
    #
    # If the DB system prompt still uses JSON format, we override it here.
    # The DB prompt is only used if it already uses the SUMMARY:/TAGS: format.
    use_plain_text_format = True
    if prompt_record and 'SUMMARY:' in prompt_record['prompt'] and 'TAGS:' in prompt_record['prompt']:
        prompt_template = prompt_record['prompt']
        use_plain_text_format = False  # DB prompt already uses plain-text format
    else:
        # Override JSON-based DB prompt with plain-text format
        prompt_template = """Analyze the following section of a technical document.

SECTION HEADING: {heading}
CONTENT:
{content}

TASK:
1. Write a single sentence that describes what this section covers for navigation purposes.
2. List the key feature names, roles, or technical concepts mentioned (e.g. OAuth, Job Card, PDF Export).

CRITICAL: Do NOT omit any unique feature name, role name, or technical requirement.

Respond in EXACTLY this format (two lines, no JSON, no extra text):
SUMMARY: <one sentence summary>
TAGS: <tag1>, <tag2>, <tag3>
"""
    
    prompt = prompt_template.format(
        heading=node['heading'],
        content=node['content']
    )
    
    try:
        start_time = time.time()
        # ROOT CAUSE FIX: use init_backoff (caller-supplied per-model value) not a
        # hardcoded 30.0.  For Mistral, _init_backoff=8.0 — the old hardcoded 30.0
        # caused backoffs of 30→60→120s per attempt, hitting the 160s outer guard
        # after only 2 retries.  Passing init_backoff lets each model use its correct
        # cadence and leaves room for more retry attempts within the guard.
        response = await invoke_llm_with_retry(llm, [HumanMessage(content=prompt)], max_attempts=5, initial_backoff=init_backoff)
        latency = int((time.time() - start_time) * 1000)

        raw_text = response.content.strip()

        # ── Parse plain-text SUMMARY:/TAGS: format ───────────────────────────────
        # OpenRouter free/low-tier models (GPT-4o-mini, Mistral, Gemini) frequently
        # return truncated JSON bodies like '\r\n  "summary"' when under rate
        # pressure — the HTTP body is cut after the first key.
        # Plain-text "SUMMARY: ... / TAGS: ..." is immune to this: even a partial
        # response contains the SUMMARY line and we still get useful data.
        raw_summary = ''
        raw_tags: list = []

        summary_match = re.search(r'SUMMARY:\s*(.+)', raw_text, re.IGNORECASE)
        tags_match    = re.search(r'TAGS:\s*(.+)',    raw_text, re.IGNORECASE)

        if summary_match:
            raw_summary = summary_match.group(1).strip()
        if tags_match:
            raw_tags = [t.strip() for t in tags_match.group(1).split(',') if t.strip()]

        # Fallback: model ignored the format and returned JSON anyway — extract from it
        if not raw_summary and not raw_tags:
            try:
                _jm = re.search(r'\{.*\}', raw_text, re.DOTALL)
                if _jm:
                    _d = json.loads(_jm.group())
                    raw_summary = str(_d.get('summary', '') or '')
                    _rt = _d.get('tags', [])
                    raw_tags = _rt if isinstance(_rt, list) else []
            except Exception:
                pass

        # Retry only for completely empty responses (< 10 chars)
        _retry = 0
        while len(raw_text) < 10 and _retry < 2:
            _retry += 1
            _wait = 15.0 * _retry
            logger.warning(
                f"summarize_and_tag_node: empty response for '{node['heading']}'. "
                f"Retrying in {_wait}s (attempt {_retry}/2)..."
            )
            await asyncio.sleep(_wait)
            response = await invoke_llm_with_retry(llm, [HumanMessage(content=prompt)], max_attempts=3, initial_backoff=20.0)
            raw_text = response.content.strip()
            latency  = int((time.time() - start_time) * 1000)
            _sm2 = re.search(r'SUMMARY:\s*(.+)', raw_text, re.IGNORECASE)
            _tm2 = re.search(r'TAGS:\s*(.+)',    raw_text, re.IGNORECASE)
            if _sm2: raw_summary = _sm2.group(1).strip()
            if _tm2: raw_tags = [t.strip() for t in _tm2.group(1).split(',') if t.strip()]

        # ── Unified token extraction ──
        usage = extract_token_usage(response)
        p_tokens = usage["prompt_tokens"]
        c_tokens = usage["completion_tokens"]

        await log_ai_interaction(
            trace_id=trace_id,
            project_id=project_id,
            agent_name=agent['name'],
            model=agent['model'],
            purpose='indexing',
            input_text=prompt,
            output_text=response.content,
            raw_response=response,
            prompt_tokens=p_tokens,
            completion_tokens=c_tokens,
            latency_ms=latency,
            status='success'
        )

        summary = raw_summary or node['heading']
        tags = raw_tags

        # Guarantee tags is always a non-empty list — fall back to the
        # heading itself so feature_tags is never stored as [].
        if not tags:
            tags = [node['heading'].strip()]

        return summary, tags

    except Exception as e:
        await log_ai_interaction(
            trace_id=trace_id,
            project_id=project_id,
            agent_name=agent.get('name', 'Indexing Agent'),
            model=agent.get('model', 'unknown'),
            purpose='indexing',
            input_text=prompt,
            status='error',
            error_message=str(e)
        )
        # FIX: on error, return the heading as a fallback tag instead of ("", [])
        fallback_tag = node['heading'].strip()
        return node['heading'], [fallback_tag] if fallback_tag else []

async def hybrid_navigate(query: str, hierarchical_map: List[Dict[str, Any]], agent: Dict[str, Any], project_id: str = None, trace_id: str = None) -> List[str]:
    """
    Navigates the Document Map using LLM reasoning (Chain of Thought).
    Returns a list of ltree paths that are relevant to the query.
    """
    from langchain_openai import ChatOpenAI
    from langchain_core.messages import SystemMessage, HumanMessage
    
    llm = ChatOpenAI(
        model=agent['model'],
        openai_api_key=agent['api_key'],
        openai_api_base=os.getenv("OPENROUTER_BASE_URL"),
        temperature=0.1,
        max_retries=0,  # Disable SDK internal retries — our invoke_llm_with_retry honors Retry-After
    )
    
    map_str = "\n".join([
        f"- ID: {n['path']} | Title: {n['heading']} | Summary: {n['summary']} | Tags: {', '.join(n.get('feature_tags', []))}"
        for n in hierarchical_map
    ])
    
    # Fetch Dynamic System Prompt
    prompt_record = await query_one("SELECT prompt FROM public.system_prompts WHERE purpose = 'navigation'")
    prompt_template = prompt_record['prompt'] if prompt_record else """
    You are a Document Navigation Expert. Given the following Map of a project document and a user query, 
    identify which sections (by ID) contain the information needed to satisfy the query.
    
    USER QUERY: {query}
    
    DOCUMENT MAP:
    {map_str}
    
    TASK:
    1. Reason through the query and the map.
    2. Select the IDs of the sections that are RELEVANT.
    3. If the query is broad, select the parent sections. If specific, select the leaf sections.
    
    RESPONSE FORMAT (JSON):
    {{
      "reasoning": "Briefly explain why you picked these sections",
      "selected_paths": ["id1", "id2", ...]
    }}
    """
    
    prompt = (
    prompt_template
    .replace("{query}", str(query))
    .replace("{map_str}", str(map_str))
)
    
    try:
        start_time = time.time()
        response = await llm.ainvoke([HumanMessage(content=prompt)])
        latency = int((time.time() - start_time) * 1000)
        
        data = json.loads(re.search(r'\{.*\}', response.content, re.DOTALL).group())
        
        # ── Unified token extraction ──
        usage = extract_token_usage(response)
        p_tokens = usage["prompt_tokens"]
        c_tokens = usage["completion_tokens"]

        await log_ai_interaction(
            trace_id=trace_id,
            project_id=project_id,
            agent_name=agent['name'],
            model=agent['model'],
            purpose='navigation',
            input_text=prompt,
            output_text=response.content,
            raw_response=response,
            prompt_tokens=p_tokens,
            completion_tokens=c_tokens,
            latency_ms=latency,
            status='success'
        )
        
        return data.get('selected_paths', [])
    except Exception as e:
        await log_ai_interaction(
            trace_id=trace_id,
            project_id=project_id,
            agent_name=agent.get('name', 'Navigation Agent'),
            model=agent.get('model', 'unknown'),
            purpose='navigation',
            input_text=prompt,
            status='error',
            error_message=str(e)
        )
        return []

async def regenerate_document_for_indexing(
    text: str,
    document_type: str,
    agent: Dict[str, Any],
    project_id: str = None,
    trace_id: str = None,
) -> str:
    """
    Asks the document template's AI agent to reformat uploaded document text into
    structured markdown with proper heading hierarchy (# / ## / ###).
    The returned markdown is then fed to parse_markdown_to_nodes so every section
    becomes a proper multi-node RAG entry with summary + tags.

    Avoids JSON parsing entirely — only markdown text is expected back, so the
    free-tier truncated-body issue ('\\r\\n  "summary"') does not apply here.

    Returns an empty string on failure so the caller falls back gracefully.
    """
    from langchain_openai import ChatOpenAI
    from langchain_core.messages import HumanMessage

    _model_name = (agent.get('model') or '').lower()
    if 'gemini' in _model_name:
        _timeout = 150
    elif 'mistral' in _model_name:
        _timeout = 60
    else:
        _timeout = 120

    llm = ChatOpenAI(
        model=agent['model'],
        openai_api_key=agent['api_key'],
        openai_api_base=os.getenv("OPENROUTER_BASE_URL"),
        temperature=0.1,
        max_retries=0,
        timeout=_timeout,
    )

    prompt = f"""You are a professional {document_type} document formatter.

TASK: Reformat the following {document_type} content into clean, well-structured markdown.

CRITICAL RULES:
1. Preserve ALL information — do not omit, summarise, or paraphrase any content
2. Use markdown headings to create a clear hierarchy:
   - # for the document title
   - ## for major sections (e.g. Executive Summary, Scope, Requirements)
   - ### for sub-sections where appropriate
3. Do NOT add any new information that is not in the source
4. Keep all numbers, lists, tables, and technical details exactly as they appear
5. Start directly with the # document title — no preamble, no commentary

SOURCE CONTENT:
{text[:15000]}

Output ONLY the reformatted markdown document:"""

    try:
        response = await invoke_llm_with_retry(
            llm, [HumanMessage(content=prompt)], max_attempts=3, initial_backoff=10.0
        )
        result = response.content.strip()

        # ── OBSERVABILITY LOGGING ──
        # Extract token usage and log the agent interaction to Loki/Grafana
        usage = extract_token_usage(response)
        p_tokens = usage["prompt_tokens"]
        c_tokens = usage["completion_tokens"]

        await log_ai_interaction(
            trace_id=trace_id,
            project_id=project_id,
            agent_name=agent.get('name', 'Unknown Agent'),
            model=agent.get('model', 'Unknown Model'),
            purpose='document_regeneration',
            input_text=prompt,
            output_text=result,
            raw_response=response,
            prompt_tokens=p_tokens,
            completion_tokens=c_tokens,
            status='success'
        )

        # Sanity check: must contain at least one markdown heading and be substantial
        if '#' in result and len(result) > 200:
            logger.info(
                f"regenerate_document_for_indexing: produced {len(result)} chars "
                f"for '{document_type}' using agent '{agent.get('name', '?')}'"
            )
            return result
        logger.warning(
            f"regenerate_document_for_indexing: response for '{document_type}' "
            f"lacks markdown structure ({len(result)} chars). Raw-text fallback."
        )
        return ""
    except Exception as e:
        logger.warning(f"regenerate_document_for_indexing failed ({e!r}). Raw-text fallback.")
        try:
            await log_ai_interaction(
                trace_id=trace_id,
                project_id=project_id,
                agent_name=agent.get('name', 'Unknown Agent'),
                model=agent.get('model', 'Unknown Model'),
                purpose='document_regeneration',
                input_text=prompt,
                status='error',
                error_message=str(e)
            )
        except Exception:
            pass
        return ""


async def extract_keywords_from_notes(notes: str, llm: Any, project_id: str = None, trace_id: str = None) -> Dict[str, List[str]]:
    """Uses LLM to extract keywords AND target headers for surgical editing."""
    if not notes or len(notes.strip()) < 5:
        return {"keywords": [], "headers": []}
    
    # 1. Fetch Dynamic Configuration
    from src.database.db import query_one
    agent = await get_agent_for_purpose("extraction")
    agent_name = agent.get("name", "Keyword Extractor")
    
    prompt_record = await query_one("SELECT prompt FROM public.system_prompts WHERE purpose = 'extraction'")
    prompt_template = prompt_record['prompt'] if prompt_record else """
    Analyze these user instructions for a document update.
    Extract:
    1. KEYWORDS: Specific subjects mentioned (e.g., "ERP", "FaceID").
    2. TARGET_HEADERS: Existing document sections where these changes likely belong (e.g., "Security", "Functional Requirements").
    
    INSTRUCTIONS: {notes}
    
    RETURN ONLY a JSON object: {{"keywords": ["kw1"], "headers": ["head1"]}}
    """
    
    prompt = prompt_template.replace("{notes}", notes)
    
    try:
        start_time = time.time()
        from langchain_core.messages import HumanMessage
        response = await invoke_llm_with_retry(llm, [HumanMessage(content=prompt)], max_attempts=5, initial_backoff=2.0)
        latency = int((time.time() - start_time) * 1000)
        
        # ── Unified token extraction ──
        usage = extract_token_usage(response)
        p_tokens = usage["prompt_tokens"]
        c_tokens = usage["completion_tokens"]

        await log_ai_interaction(
            trace_id=trace_id,
            project_id=project_id,
            agent_name=agent_name,
            model=getattr(llm, 'model_name', agent.get('model', 'unknown')),
            purpose='extraction',
            input_text=prompt,
            output_text=response.content,
            raw_response=response,
            prompt_tokens=p_tokens,
            completion_tokens=c_tokens,
            latency_ms=latency,
            status='success'
        )

        match = re.search(r'\{.*\}', response.content, re.DOTALL)
        if match:
            return json.loads(match.group())
        return {"keywords": [], "headers": []}

    except Exception as e:
        await log_ai_interaction(
            trace_id=trace_id,
            project_id=project_id,
            agent_name=agent_name,
            model="unknown",
            purpose='extraction',
            input_text=prompt,
            status='error',
            error_message=str(e)
        )
        return {"keywords": [], "headers": []}

async def categorize_transcript(transcript: str, project_id: str = None, trace_id: str = None) -> Dict[str, str]:
    """Analyzes a transcript to identify the call category (Discovery, Sales, etc.)."""
    if not transcript or len(transcript.strip()) < 50:
        return {"category": "Unknown", "reasoning": "Transcript too short for analysis."}
    
    start_time = time.time()
    try:
        from langchain_openai import ChatOpenAI
        from langchain_core.messages import HumanMessage
        
        # 1. Fetch Dynamic Agent
        agent = await get_agent_for_purpose("categorization")
        if not agent:
             return {"category": "Unknown", "reasoning": "Categorization agent not configured."}
             
        llm = ChatOpenAI(
            model=agent['model'],
            api_key=agent['api_key'],
            base_url=os.getenv("OPENROUTER_BASE_URL"),
            temperature=0,
            streaming=False,
            max_retries=0,  # Disable SDK internal retries — our invoke_llm_with_retry honors Retry-After
        )
        
        # 2. Fetch Dynamic Prompt
        prompt_record = await query_one("SELECT prompt FROM public.system_prompts WHERE purpose = 'transcript_categorization'")
        prompt_template = prompt_record['prompt'] if prompt_record else "Categorize this transcript: {transcript}. Return JSON with 'category' and 'reasoning'."
        
        # Use replace instead of format to avoid KeyError if the prompt contains other curly braces
        prompt = prompt_template.replace("{transcript}", transcript[:10000])

        # 3. Execution with Retries for 429 / Rate Limits
        try:
            response = await invoke_llm_with_retry(llm, [HumanMessage(content=prompt)], max_attempts=3, initial_backoff=30.0)
            latency = int((time.time() - start_time) * 1000)
            
            # Robust JSON extraction
            match = re.search(r'\{.*\}', response.content, re.DOTALL)
            if match:
                data = json.loads(match.group())
                
                # ── Unified token extraction ──
                usage = extract_token_usage(response)

                await log_ai_interaction(
                    trace_id=trace_id,
                    project_id=project_id,
                    agent_name=agent['name'],
                    model=agent['model'],
                    purpose='transcript_categorization',
                    input_text=prompt,
                    output_text=response.content,
                    raw_response=response,
                    prompt_tokens=usage["prompt_tokens"],
                    completion_tokens=usage["completion_tokens"],
                    latency_ms=latency,
                    status='success'
                )
                return data
            else:
                raise Exception("AI response did not contain a valid JSON block.")
                
        except Exception as ai_err:
            latency = int((time.time() - start_time) * 1000)
            await log_ai_interaction(
                trace_id=trace_id,
                project_id=project_id,
                agent_name=agent['name'],
                model=agent['model'],
                purpose='transcript_categorization',
                input_text=prompt,
                status='error',
                error_message=str(ai_err),
                latency_ms=latency
            )
            raise ai_err
            
    except Exception as e:
        logger.error(f"Error in transcript categorization: {e}")
        return {"category": "Error", "reasoning": str(e)}
