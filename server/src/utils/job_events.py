"""
job_events.py
─────────────
Lightweight in-process pub/sub bus for job status events.

When the JobQueueWorker marks a job completed or failed, it calls
`publish(job_id, event)`.  Any WebSocket handler waiting on that job_id
will receive the event immediately via an asyncio.Queue — no polling needed.

Design choices:
  • Pure asyncio — no Redis, no RabbitMQ, no extra dependencies.
  • Multiple subscribers per job are supported (e.g. two browser tabs open).
  • Subscribers that disconnect are cleaned up automatically.
  • The bus is a singleton module-level dict; it is safe because all FastAPI
    coroutines run in the same event loop (single process).
"""

import asyncio
import logging
from typing import Dict, List

logger = logging.getLogger("job_events")

# job_id → list of asyncio.Queue objects, one per WebSocket subscriber
_subscribers: Dict[str, List[asyncio.Queue]] = {}


def subscribe(job_id: str) -> asyncio.Queue:
    """
    Register interest in a specific job.  Returns a Queue that will receive
    exactly one dict payload when the job reaches a terminal state
    (completed / failed / cancelled).

    The caller is responsible for calling `unsubscribe` when it is done,
    even if it never received an event (e.g. the WebSocket disconnected).
    """
    q: asyncio.Queue = asyncio.Queue(maxsize=1)
    _subscribers.setdefault(job_id, []).append(q)
    logger.debug(f"[job_events] New subscriber for job {job_id} — total={len(_subscribers[job_id])}")
    return q


def unsubscribe(job_id: str, q: asyncio.Queue) -> None:
    """Remove a subscriber queue.  Safe to call even if already removed."""
    bucket = _subscribers.get(job_id)
    if bucket and q in bucket:
        bucket.remove(q)
        logger.debug(f"[job_events] Unsubscribed from job {job_id} — remaining={len(bucket)}")
        if not bucket:
            _subscribers.pop(job_id, None)


def publish(job_id: str, event: dict) -> None:
    """
    Push a terminal-state event to all subscribers of `job_id`.

    This is intentionally synchronous (not async) so it can be called
    directly from `_mark_completed` / `_mark_failed` without an await.
    asyncio.Queue.put_nowait is safe from any coroutine context.
    """
    bucket = _subscribers.get(job_id)
    if not bucket:
        return  # nobody is watching — that is fine

    logger.info(f"[job_events] Publishing '{event.get('status')}' for job {job_id} to {len(bucket)} subscriber(s)")
    for q in list(bucket):          # snapshot so unsubscribe mid-loop is safe
        try:
            q.put_nowait(event)
        except asyncio.QueueFull:
            # The subscriber already has a pending event (e.g. rapid duplicate publish)
            pass
