"""
ws/job_status.py
────────────────
WebSocket endpoint: GET /api/ws/jobs/{job_id}

The client connects immediately after the upload API call returns a job_id.
The server:
  1. Checks whether the job is already terminal (completed / failed / cancelled)
     and, if so, sends the final event and closes immediately — handles the
     race condition where the job finishes before the WebSocket connects.
  2. Otherwise, subscribes to the in-process pub/sub bus (job_events.py) and
     waits.  When the worker marks the job completed or failed, the bus pushes
     the event to this coroutine, which forwards it to the browser and closes.
  3. Sends a heartbeat ping every 15 s so load-balancers/proxies don't kill
     idle connections during long-running AI generation jobs.
  4. Cleans up the subscription on any disconnect (browser tab close, timeout).

Auth: the JWT token is sent as a query parameter (?token=...) because browser
WebSocket APIs do not support custom headers.  The same JWT validation logic
used by the global HTTP middleware is applied here.
"""

import asyncio
import json
import logging
import os

from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query
from jose import JWTError, jwt as jose_jwt

from src.utils.job_events import subscribe, unsubscribe
from src.utils.job_queue import get_job_status

logger = logging.getLogger("ws_job_status")

router = APIRouter()

# How often to send a ping frame to keep the connection alive (seconds)
_HEARTBEAT_INTERVAL = 15

# Maximum time to wait for a job to finish over WebSocket (seconds).
# After this, we send a "timeout" event and close — the client falls back
# to the existing timeout-state UI.
_WS_TIMEOUT = 310  # slightly longer than the frontend's 300 s POLL_TIMEOUT_MS


@router.websocket("/jobs/{job_id}")
async def job_status_ws(
    websocket: WebSocket,
    job_id: str,
    token: str = Query(..., description="JWT access token (query param — WS headers not supported in browsers)"),
):
    # ── Auth ─────────────────────────────────────────────────────────────────
    try:
        jose_jwt.decode(token, os.getenv("JWT_SECRET"), algorithms=["HS256"])
    except JWTError:
        await websocket.close(code=4001, reason="Invalid or expired token")
        return

    await websocket.accept()
    logger.info(f"[WS] Client connected for job {job_id}")

    q = subscribe(job_id)

    try:
        # ── Fast-path: job already finished before we connected ───────────────
        existing = await get_job_status(job_id)
        if existing and existing["status"] in ("completed", "failed", "cancelled"):
            event: dict = {"status": existing["status"], "job_id": job_id}
            if existing["status"] == "completed":
                event["result"] = existing.get("result")
            else:
                first_line = (existing.get("error") or "Unknown error").split("\n")[0]
                event["error"] = first_line

            await websocket.send_text(json.dumps(event))
            logger.info(f"[WS] Job {job_id} already {existing['status']} — sent and closing")
            return

        # ── Wait for the worker to publish a terminal event ───────────────────
        elapsed = 0.0
        while elapsed < _WS_TIMEOUT:
            try:
                event = await asyncio.wait_for(q.get(), timeout=_HEARTBEAT_INTERVAL)
                await websocket.send_text(json.dumps(event))
                logger.info(f"[WS] Forwarded '{event.get('status')}' event for job {job_id}")
                return

            except asyncio.TimeoutError:
                elapsed += _HEARTBEAT_INTERVAL
                try:
                    await websocket.send_text(json.dumps({"type": "ping", "elapsed": elapsed}))
                except Exception:
                    logger.info(f"[WS] Client disconnected during ping for job {job_id}")
                    return

        # ── Timeout: job still running after _WS_TIMEOUT seconds ─────────────
        await websocket.send_text(json.dumps({
            "status": "timeout",
            "job_id": job_id,
            "message": "Job is still running. You can safely close this modal and check back later.",
        }))
        logger.warning(f"[WS] Timeout waiting for job {job_id} — sent timeout event")

    except WebSocketDisconnect:
        logger.info(f"[WS] Client disconnected for job {job_id}")

    except Exception as exc:
        logger.error(f"[WS] Unexpected error for job {job_id}: {exc}", exc_info=True)
        try:
            await websocket.send_text(json.dumps({"status": "error", "job_id": job_id, "error": str(exc)}))
        except Exception:
            pass

    finally:
        unsubscribe(job_id, q)
        logger.debug(f"[WS] Cleaned up subscription for job {job_id}")
