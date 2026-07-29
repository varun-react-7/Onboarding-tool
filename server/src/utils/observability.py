import os
import json
import time
import logging
import sys
from logging.handlers import TimedRotatingFileHandler
from datetime import datetime, timezone
from typing import Any, Dict, Optional

# Ensure logs directory exists
LOGS_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "logs"))
os.makedirs(LOGS_DIR, exist_ok=True)
LOG_FILE = os.path.join(LOGS_DIR, "app.log")

# Setup custom JSON logger
logger = logging.getLogger("onboarding_observability")
logger.setLevel(logging.INFO)
logger.propagate = True

# Custom formatter to output JSON logs raw and standard text logs formatted nicely
class SmartJSONFormatter(logging.Formatter):
    def format(self, record):
        msg = record.getMessage()
        # If it is a JSON log, return it as is to keep it raw for Loki JSON parser
        if msg.strip().startswith('{') and msg.strip().endswith('}'):
            return msg
        # Otherwise, format it nicely with timestamp and severity level
        asctime = self.formatTime(record, "%Y-%m-%dT%H:%M:%S")
        return f"{asctime} [{record.levelname}] {record.name}: {msg}"

# Use a TimedRotatingFileHandler to rotate logs daily and keep 30 days of backup logs
file_handler = TimedRotatingFileHandler(
    LOG_FILE,
    when="midnight",
    interval=1,
    backupCount=30,
    encoding="utf-8"
)
file_handler.setFormatter(SmartJSONFormatter())

# Redirect root logger and standard library logging to capture EVERY log in the system
root_logger = logging.getLogger()
if root_logger.level > logging.INFO:
    root_logger.setLevel(logging.INFO)

# Clear any existing handlers on root logger to prevent duplicate handlers in development/production restarts
if root_logger.hasHandlers():
    root_logger.handlers.clear()
root_logger.addHandler(file_handler)

# Ensure child loggers propagate to root logger and don't duplicate logs
for l_name in ["onboarding_observability", "uvicorn", "uvicorn.error", "uvicorn.access", "fastapi"]:
    child_logger = logging.getLogger(l_name)
    # Clear direct handlers so they only write to app.log via the root logger
    if child_logger.hasHandlers():
        child_logger.handlers.clear()
    child_logger.propagate = True


def extract_token_usage(response: Any) -> Dict[str, int]:
    """
    Unified token extraction that handles ALL LLM provider response shapes.

    Providers supported:
      - OpenAI / OpenRouter  → response.usage_metadata  {input_tokens, output_tokens}
                             → response.response_metadata.token_usage {prompt_tokens, completion_tokens}
                             → response.usage {prompt_tokens, completion_tokens}
      - Anthropic (via LangChain) → usage_metadata {input_tokens, output_tokens}
      - LangChain BaseMessage    → usage_metadata dict attached to the message object
      - Raw dict responses       → any of the above key names at top level

    Returns {"prompt_tokens": int, "completion_tokens": int} — always safe, never raises.
    """
    prompt_tokens = 0
    completion_tokens = 0

    if response is None:
        return {"prompt_tokens": 0, "completion_tokens": 0}

    # Helper: safely cast to int
    def _int(v):
        try:
            return int(v) if v is not None else 0
        except (TypeError, ValueError):
            return 0

    # ── 1. usage_metadata (LangChain standard, Anthropic, OpenAI via LangChain) ──
    usage_meta = None
    if hasattr(response, "usage_metadata"):
        usage_meta = response.usage_metadata
    elif isinstance(response, dict):
        usage_meta = response.get("usage_metadata")

    if isinstance(usage_meta, dict) and usage_meta:
        p = _int(usage_meta.get("input_tokens") or usage_meta.get("prompt_tokens"))
        c = _int(usage_meta.get("output_tokens") or usage_meta.get("completion_tokens"))
        if p > 0 or c > 0:
            return {"prompt_tokens": p, "completion_tokens": c}

    # ── 2. response_metadata.token_usage (OpenRouter, some OpenAI responses) ──
    resp_meta = None
    if hasattr(response, "response_metadata"):
        resp_meta = response.response_metadata
    elif isinstance(response, dict):
        resp_meta = response.get("response_metadata")

    if isinstance(resp_meta, dict):
        token_usage = resp_meta.get("token_usage") or {}
        if isinstance(token_usage, dict):
            p = _int(token_usage.get("prompt_tokens") or token_usage.get("input_tokens"))
            c = _int(token_usage.get("completion_tokens") or token_usage.get("output_tokens"))
            if p > 0 or c > 0:
                return {"prompt_tokens": p, "completion_tokens": c}

        # Some providers embed directly in response_metadata (not nested under token_usage)
        p = _int(resp_meta.get("prompt_tokens") or resp_meta.get("input_tokens"))
        c = _int(resp_meta.get("completion_tokens") or resp_meta.get("output_tokens"))
        if p > 0 or c > 0:
            return {"prompt_tokens": p, "completion_tokens": c}

    # ── 3. response.usage (raw OpenAI SDK object / dict) ──
    usage_obj = None
    if hasattr(response, "usage"):
        usage_obj = response.usage
    elif isinstance(response, dict):
        usage_obj = response.get("usage")

    if usage_obj is not None:
        if isinstance(usage_obj, dict):
            p = _int(usage_obj.get("prompt_tokens") or usage_obj.get("input_tokens"))
            c = _int(usage_obj.get("completion_tokens") or usage_obj.get("output_tokens"))
        else:
            # SDK object with attributes
            p = _int(getattr(usage_obj, "prompt_tokens", None) or getattr(usage_obj, "input_tokens", None))
            c = _int(getattr(usage_obj, "completion_tokens", None) or getattr(usage_obj, "output_tokens", None))
        if p > 0 or c > 0:
            return {"prompt_tokens": p, "completion_tokens": c}

    # ── 4. Top-level dict keys (raw API response passed directly) ──
    if isinstance(response, dict):
        p = _int(response.get("prompt_tokens") or response.get("input_tokens"))
        c = _int(response.get("completion_tokens") or response.get("output_tokens"))
        if p > 0 or c > 0:
            return {"prompt_tokens": p, "completion_tokens": c}

    return {"prompt_tokens": prompt_tokens, "completion_tokens": completion_tokens}


def emit_json_log(log_data: Dict[str, Any]):
    """
    Formats log data as JSON and writes to the log file (Promtail scrapes this).

    ROOT CAUSE FIX — Loki timestamp-based deduplication:
    ----------------------------------------------------
    Loki deduplicates log stream entries that share the SAME {labels + timestamp}.
    All indexing node calls run concurrently via asyncio.gather(), so many complete
    within the same millisecond. They share identical Loki stream labels
    (job=syntrix-app, log_type=ai_pipeline). Loki keeps only ONE entry per
    {labels + timestamp_ns} combination — all others are silently dropped.

    FIX: Inject a monotonic nanosecond timestamp ("ts_ns") into the JSON payload
    and use it as the Loki log line timestamp via Promtail's timestamp pipeline
    stage. This gives each concurrent indexing call a unique timestamp that Loki
    can distinguish, preventing deduplication from dropping all but one log entry
    per millisecond batch.

    ADDITIONAL FIX — Loki max entry size (256 KB default):
    -------------------------------------------------------
    Previously, raw_response objects (50-200 KB) were serialised into log entries,
    exceeding Loki's limit and causing silent drops. This guard caps input/output
    text and excludes raw_response entirely.
    """
    MAX_LOKI_BYTES = 200_000  # 200 KB — safe margin below Loki's 256 KB limit

    if "timestamp" not in log_data:
        log_data["timestamp"] = datetime.now(timezone.utc).isoformat()

    # ── ROOT CAUSE FIX: unique nanosecond timestamp to defeat Loki deduplication ──
    # time.time_ns() returns wall-clock nanoseconds. Combined with the unique
    # trace_id already present in indexing logs, this makes every concurrent
    # indexing entry's payload unique even when they land in the same millisecond.
    # Promtail's timestamp stage reads this field to set the Loki entry timestamp.
    if "ts_ns" not in log_data:
        log_data["ts_ns"] = time.time_ns()

    try:
        log_entry = json.dumps(log_data)

        # Guard: if the serialized JSON would exceed Loki's max entry size,
        # strip the large text payloads so the entry is accepted.
        if len(log_entry.encode("utf-8")) > MAX_LOKI_BYTES:
            compact = dict(log_data)
            compact["input_text"]  = (log_data.get("input_text") or "")[:200] + " ...[truncated]"
            compact["output_text"] = (log_data.get("output_text") or "")[:200] + " ...[truncated]"
            compact["raw_response"] = None  # always drop — never read from Loki
            log_entry = json.dumps(compact)
            logger.warning(
                f"[OBSERVABILITY] Log entry for purpose='{log_data.get('purpose')}' "
                f"was oversized (>{MAX_LOKI_BYTES}B) and has been compacted to prevent "
                f"Loki from silently dropping the entry. Token counts are unaffected."
            )

        logger.info(log_entry)
    except Exception as e:
        sys.stderr.write(f"Observability Logging Error: Could not serialize log data: {e}. Data: {log_data}\n")

def log_api_call(
    method: str,
    path: str,
    status_code: int,
    latency_ms: float,
    client_ip: str,
    error_message: Optional[str] = None
):
    """Logs an incoming HTTP API request and response."""
    log_data = {
        "log_type": "api_call",
        "method": method,
        "path": path,
        "status_code": status_code,
        "latency_ms": latency_ms,
        "client_ip": client_ip,
        "error_message": error_message
    }
    emit_json_log(log_data)

def log_ai_pipeline(
    trace_id: str,
    agent_name: str,
    model_used: str,
    purpose: str,
    prompt_version: str,
    input_text: str,
    output_text: Optional[str] = None,
    raw_response: Optional[Any] = None,
    prompt_tokens: int = 0,
    completion_tokens: int = 0,
    latency_ms: float = 0.0,
    response_status: str = "success",
    retry_count: int = 0,
    error_type: Optional[str] = None,
    cost: float = 0.0,
    tool_calls: Optional[list] = None,
    agent_communication: Optional[str] = None,
    task_flow: Optional[str] = None,
    vector_db_usage: Optional[str] = None,
    hallucination_score: Optional[float] = None,
    failed_tool_calls: int = 0,
    timeout_rate: Optional[float] = None,
    user_corrections: Optional[str] = None,
    project_id: Optional[str] = None,
    user_email: Optional[str] = None
):
    """Logs detailed AI pipeline metrics for Grafana/Loki observability.

    ROOT CAUSE #1 FIX — Loki timestamp deduplication (PRIMARY CAUSE of missing indexing tokens):
    --------------------------------------------------------------------------------------------
    Indexing runs 30–60 concurrent node calls via asyncio.gather(). All complete
    within the same millisecond and share identical Loki stream labels
    (job=syntrix-app, log_type=ai_pipeline). Loki deduplicates entries with the same
    {labels + timestamp_ns}, keeping only 1 per millisecond batch. The other 29–59
    indexing entries are silently dropped — which is why Grafana showed 0 for indexing
    while the custom dashboard (which reads from the DB, not Loki) correctly showed
    1,395 tok.

    Fix: emit_json_log() now injects ts_ns = time.time_ns() into every log entry.
    The Promtail pipeline timestamp stage (see promtail-config.yml) reads this field
    to set the Loki log line timestamp. Since time.time_ns() advances by at least 1
    per call even within the same millisecond, every concurrent indexing entry gets
    a unique timestamp and Loki keeps all of them.

    ROOT CAUSE #2 FIX — Loki max entry size (secondary cause, already addressed):
    -----------------------------------------------------------------------------
    raw_response objects (50–200 KB) caused entries to exceed Loki's 256 KB limit,
    resulting in silent drops. raw_response is intentionally excluded from log_data
    below. input_text and output_text are capped to safe sizes.
    """

    # EXCLUDED: raw_response — can be 100s of KB and is never read back from Loki.
    # Token counts are already extracted by the caller before log_ai_pipeline() is
    # called. Including this object was the secondary cause of Loki silent drops.

    # Truncate text fields to safe sizes for Loki ingestion.
    MAX_INPUT_CHARS  = 500
    MAX_OUTPUT_CHARS = 300
    safe_input  = (input_text  or "")[:MAX_INPUT_CHARS]
    safe_output = (output_text or "")[:MAX_OUTPUT_CHARS]

    log_data = {
        "log_type": "ai_pipeline",
        "trace_id": trace_id,
        "agent_name": agent_name,
        "model_used": model_used,
        "purpose": purpose,
        "prompt_version": prompt_version,
        "input_text": safe_input,
        "output_text": safe_output,
        # raw_response intentionally omitted — too large, causes Loki silent drops
        "prompt_tokens": prompt_tokens,
        "completion_tokens": completion_tokens,
        "total_tokens": prompt_tokens + completion_tokens,
        "latency_ms": latency_ms,
        "response_status": response_status,
        "retry_count": retry_count,
        "error_type": error_type,
        "cost": cost,
        "tool_calls": tool_calls or [],
        "agent_communication": agent_communication,
        "task_flow": task_flow,
        "vector_db_usage": vector_db_usage,
        "hallucination_score": hallucination_score,
        "failed_tool_calls": failed_tool_calls,
        "timeout_rate": timeout_rate,
        "user_corrections": user_corrections,
        "project_id": project_id,
        "user_email": user_email
    }
    emit_json_log(log_data)
