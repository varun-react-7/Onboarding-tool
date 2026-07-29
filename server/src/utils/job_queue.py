import asyncio
import json
import logging
import traceback
from datetime import datetime, timezone
from typing import Dict, Any, Callable, Optional
import uuid

from src.database.db import get_pool
from src.utils.job_events import publish as _publish_job_event

logger = logging.getLogger("onboarding_job_queue")

# Global registry for task handlers
_handlers: Dict[str, Callable[[Dict[str, Any]], Any]] = {}

# ---------------------------------------------------------------------------
# NON-RETRYABLE ERROR PATTERNS
# ---------------------------------------------------------------------------
# These error substrings indicate a data-integrity or configuration problem
# that WILL NOT be fixed by retrying (e.g. the referenced project/client row
# no longer exists).  Jobs that match are immediately marked 'failed' rather
# than being re-queued, preventing the spurious AI pipeline calls visible in
# logs as phantom agent invocations after a document is already generated.
# ---------------------------------------------------------------------------
_NON_RETRYABLE_PATTERNS = (
    "violates foreign key constraint",   # FK violation — bad project/client id
    "is not present in table",           # FK detail phrase
    "no handler registered",             # misconfigured task type
    "does not exist",                    # table/column missing — schema mismatch
    "invalid input syntax for type uuid",# caller passed a malformed UUID
    "validation agent not configured",   # validation agent unconfigured
    "not found in ai_agents table",      # validation agent missing from DB
    "no active validation config configured", # validation config unconfigured
    "no generated artifacts available for validation", # no documents generated yet
    "no active document templates configured", # template list is empty
    "no document nodes found for any artifact", # nodes are missing or empty
    "no active embedding agent configured", # embedding agent unconfigured
    "no api key found for embedding agent", # embedding agent lacks key
    "no active ai agent configured",     # agent missing for purpose
    "no ai agent assigned to",           # no agent assigned to document template
    "generation config for",             # missing document template config
)

def _is_non_retryable(error_msg: str) -> bool:
    """Return True if the error message indicates a non-retryable failure."""
    lower = error_msg.lower()
    return any(pat.lower() in lower for pat in _NON_RETRYABLE_PATTERNS)


def register_handler(task_type: str, handler_func: Callable[[Dict[str, Any]], Any]):
    """Register a handler function for a specific task type."""
    _handlers[task_type] = handler_func
    logger.info(f"Registered background task handler for task_type: '{task_type}'")

class UUIDEncoder(json.JSONEncoder):
    """Custom JSON encoder supporting UUID, datetime, and other non-serializable objects."""
    def default(self, obj):
        if isinstance(obj, uuid.UUID):
            return str(obj)
        if isinstance(obj, datetime):
            return obj.isoformat()
        try:
            return super().default(obj)
        except TypeError:
            return str(obj)

async def enqueue_job(task_type: str, payload: Dict[str, Any], max_attempts: int = 3) -> str:
    """
    Enqueue a background job in the PostgreSQL jobs queue.
    Returns the job UUID as a string.
    """
    pool = await get_pool()
    job_id = str(uuid.uuid4())

    query = """
        INSERT INTO public.jobs (id, task_type, payload, status, max_attempts, retry_after, created_at, updated_at)
        VALUES ($1, $2, $3::jsonb, 'pending', $4, NOW(), NOW(), NOW())
        RETURNING id;
    """

    async with pool.acquire() as conn:
        await conn.execute(query, job_id, task_type, json.dumps(payload, cls=UUIDEncoder), max_attempts)
        logger.info(f"Enqueued background job '{job_id}' of type '{task_type}'")
        return job_id

async def get_job_status(job_id: str) -> Optional[Dict[str, Any]]:
    """Fetch status, attempts, result, and errors for a specific job."""
    pool = await get_pool()
    query = """
        SELECT id, task_type, status, attempts, max_attempts, result, error,
               locked_at, started_at, completed_at, retry_after, created_at, updated_at
        FROM public.jobs
        WHERE id = $1;
    """
    async with pool.acquire() as conn:
        row = await conn.fetchrow(query, job_id)
        if not row:
            return None

        job = dict(row)

        # Safely deserialize result if it is returned as a string representation of JSON
        # (uses a loop in case of double-serialization in the DB)
        while "result" in job and isinstance(job["result"], str):
            try:
                parsed = json.loads(job["result"])
                if parsed == job["result"]:
                    break
                job["result"] = parsed
            except Exception as e:
                logger.debug(f"Could not parse job result as JSON: {e}")
                break

        # Safely deserialize payload if present and it's a string representation of JSON
        while "payload" in job and isinstance(job["payload"], str):
            try:
                parsed = json.loads(job["payload"])
                if parsed == job["payload"]:
                    break
                job["payload"] = parsed
            except Exception as e:
                logger.debug(f"Could not parse job payload as JSON: {e}")
                break

        return job

class JobQueueWorker:
    """
    Background worker that polls the PostgreSQL 'jobs' table using SKIP LOCKED,
    delegates tasks to registered handlers, and handles retries/failures.
    """
    def __init__(self, poll_interval_seconds: float = 2.0, max_concurrent_jobs: int = 3):
        self.poll_interval_seconds = poll_interval_seconds
        self.max_concurrent_jobs = max_concurrent_jobs
        self._running = False
        self._task: Optional[asyncio.Task] = None
        self._cleanup_task: Optional[asyncio.Task] = None
        self._active_tasks: set = set()  # Track all running job tasks

    def start(self):
        """Start the background processing and cleanup loops."""
        if not self._running:
            self._running = True
            self._task = asyncio.create_task(self._worker_loop())
            self._cleanup_task = asyncio.create_task(self._cleanup_loop())
            logger.info("Background job queue worker and cleanup loops started successfully.")

    async def stop(self):
        """Gracefully stop the loops and wait for active tasks to complete."""
        if self._running:
            self._running = False
            logger.info("Stopping background job queue worker...")

            # Cancel polling loops
            if self._task:
                self._task.cancel()
                try:
                    await self._task
                except asyncio.CancelledError:
                    pass
            if self._cleanup_task:
                self._cleanup_task.cancel()
                try:
                    await self._cleanup_task
                except asyncio.CancelledError:
                    pass

            # Wait for active job tasks to complete (max 30 seconds)
            if self._active_tasks:
                logger.info(f"Waiting for {len(self._active_tasks)} active job tasks to complete...")
                try:
                    await asyncio.wait_for(asyncio.gather(*self._active_tasks, return_exceptions=True), timeout=30)
                except asyncio.TimeoutError:
                    logger.warning("Timeout waiting for job tasks, cancelling remaining tasks")
                    for task in self._active_tasks:
                        if not task.done():
                            task.cancel()

            logger.info("Background job queue worker stopped.")

    async def _worker_loop(self):
        """Continuous polling loop using FOR UPDATE SKIP LOCKED."""
        pool = await get_pool()
        while self._running:
            try:
                # Clean up completed tasks to allow new ones to be claimed
                self._active_tasks = {task for task in self._active_tasks if not task.done()}

                # Only claim new jobs if we haven't reached max concurrency
                if len(self._active_tasks) < self.max_concurrent_jobs:
                    job = await self._claim_next_job(pool)

                    if job:
                        logger.info(f"Worker picked up job {job['id']} ({job['task_type']}) - Active: {len(self._active_tasks)}/{self.max_concurrent_jobs}")
                        # Create tracked task with timeout protection
                        task = asyncio.create_task(self._process_job_with_timeout(job))
                        self._active_tasks.add(task)
                        # Continue polling immediately to claim more jobs up to the limit
                        continue
            except Exception as e:
                logger.error(f"Error in background job worker polling loop: {e}\n{traceback.format_exc()}")

            # Sleep if no jobs available, at concurrency limit, or if an error occurred
            await asyncio.sleep(self.poll_interval_seconds)

    async def _claim_next_job(self, pool) -> Optional[Dict[str, Any]]:
        """
        Queries for the next pending job that is due (retry_after <= NOW()),
        locks it using SKIP LOCKED, updates state to 'processing', and commits,
        releasing the lock/connection quickly.

        locked_at  — when the worker claimed the row (queue-wait = locked_at - created_at).
        started_at — set inside _process_job once the handler actually begins executing
                     (handler-start latency = started_at - locked_at).
        """
        async with pool.acquire() as conn:
            async with conn.transaction():
                # Lock and fetch next available job that is ready to run
                row = await conn.fetchrow("""
                    SELECT id, task_type, payload, attempts, max_attempts
                    FROM public.jobs
                    WHERE status = 'pending'
                      AND retry_after <= NOW()
                    ORDER BY created_at ASC
                    FOR UPDATE SKIP LOCKED
                    LIMIT 1;
                """)

                if not row:
                    return None

                job_id = row['id']

                # Increment attempts and mark as processing.
                # started_at is intentionally NOT set here — it is set in _process_job
                # when the handler begins, so queue-wait vs handler latency are distinguishable.
                await conn.execute("""
                    UPDATE public.jobs
                    SET status = 'processing',
                        attempts = attempts + 1,
                        locked_at = NOW(),
                        updated_at = NOW()
                    WHERE id = $1;
                """, job_id)

                # Return the post-increment attempt count so _mark_failed compares correctly.
                return {
                    "id": str(job_id),
                    "task_type": row["task_type"],
                    "payload": json.loads(row["payload"]) if isinstance(row["payload"], str) else row["payload"],
                    "attempts": row["attempts"] + 1,   # reflects the increment we just applied
                    "max_attempts": row["max_attempts"]
                }

    async def _process_job(self, job: Dict[str, Any]):
        """Execute the job handler and handle results/errors."""
        job_id = job["id"]
        task_type = job["task_type"]
        payload = job["payload"]

        handler = _handlers.get(task_type)
        if not handler:
            error_msg = f"No handler registered for task type: '{task_type}'"
            logger.error(error_msg)
            # No handler will never appear by retrying — fail permanently.
            await self._mark_failed(job_id, error_msg, job["max_attempts"], job["max_attempts"])
            return

        try:
            # Stamp started_at now — the handler is about to run.
            # This separates queue-wait time (locked_at - created_at) from
            # handler start latency (started_at - locked_at).
            pool = await get_pool()
            async with pool.acquire() as conn:
                await conn.execute(
                    "UPDATE public.jobs SET started_at = NOW(), updated_at = NOW() WHERE id = $1;",
                    job_id
                )

            logger.info(f"Executing handler for job {job_id}...")
            result = await handler(payload)

            await self._mark_completed(job_id, result)
            logger.info(f"Successfully completed job {job_id}")

        except Exception as e:
            err_trace = traceback.format_exc()
            full_error = f"{str(e)}\n{err_trace}"
            logger.error(f"Error executing job {job_id}: {e}\n{err_trace}")

            # Check if this is a 4xx client/validation error (e.g. FastAPI HTTPException)
            # Retrying a 4xx client/validation error is useless as the payload or config hasn't changed.
            is_4xx_http_error = False
            if hasattr(e, "status_code"):
                try:
                    status_code = int(e.status_code)
                    if 400 <= status_code < 500:
                        is_4xx_http_error = True
                except (TypeError, ValueError):
                    pass

            if is_4xx_http_error or _is_non_retryable(str(e)):
                # Data-integrity or config error — retrying will never fix this.
                # Skip straight to permanent failure to avoid phantom AI pipeline calls.
                logger.error(
                    f"Job {job_id} failed with a non-retryable error "
                    f"(HTTP 4xx / config / integrity). Marking as permanently failed. "
                    f"Error: {str(e)[:200]}"
                )
                await self._mark_failed(job_id, full_error, job["max_attempts"], job["max_attempts"])
            else:
                await self._mark_failed(job_id, full_error, job["attempts"], job["max_attempts"])

    async def _process_job_with_timeout(self, job: Dict[str, Any]):
        """Wrap job processing with a timeout to prevent indefinite hangs."""
        job_id = job["id"]
        task_type = job["task_type"]
        timeout_seconds = 1200  # 20 minutes - max execution time for long-running tasks like document generation

        try:
            await asyncio.wait_for(self._process_job(job), timeout=timeout_seconds)
        except asyncio.TimeoutError:
            error_msg = f"Job execution timeout after {timeout_seconds} seconds"
            logger.error(f"Job {job_id} ({task_type}) {error_msg}")
            await self._mark_failed(job_id, error_msg, job["attempts"], job["max_attempts"])
        except Exception as e:
            # Already handled in _process_job, just log outer exception
            logger.error(f"Outer exception in job {job_id}: {e}")

    async def _mark_completed(self, job_id: str, result: Any):
        """Mark a job as completed and save the result."""
        pool = await get_pool()
        query = """
            UPDATE public.jobs
            SET status = 'completed',
                result = $2::jsonb,
                completed_at = NOW(),
                updated_at = NOW()
            WHERE id = $1;
        """
        async with pool.acquire() as conn:
            await conn.execute(query, job_id, json.dumps(result, cls=UUIDEncoder))

        # Push terminal event to any WebSocket subscribers (replaces client-side polling)
        _publish_job_event(job_id, {"status": "completed", "job_id": job_id, "result": result})

    async def _mark_failed(self, job_id: str, error_msg: str, current_attempts: int, max_attempts: int):
        """
        Handle job failure. current_attempts is already the post-increment value from
        _claim_next_job, so comparing it directly against max_attempts is correct.

        On retry: compute an exponential backoff delay (30s * 2^attempt, capped at 30 min)
        and set retry_after so the job won't be re-claimed until the delay has elapsed.

        Non-retryable errors (FK violations, bad UUIDs, missing handlers) should pass
        current_attempts == max_attempts so this method always falls into the 'failed'
        branch — callers enforce that contract before calling here.
        """
        pool = await get_pool()

        if current_attempts < max_attempts:
            # Exponential backoff: 30s, 60s, 120s, ... capped at 1800s (30 min)
            delay_seconds = min(30 * (2 ** current_attempts), 1800)
            query = """
                UPDATE public.jobs
                SET status = 'pending',
                    error = $2,
                    retry_after = NOW() + ($3 * interval '1 second'),
                    updated_at = NOW()
                WHERE id = $1;
            """
            async with pool.acquire() as conn:
                await conn.execute(query, job_id, error_msg, delay_seconds)
            logger.info(
                f"Job {job_id} failed on attempt {current_attempts}/{max_attempts}. "
                f"Rescheduling with {delay_seconds}s backoff."
            )
        else:
            query = """
                UPDATE public.jobs
                SET status = 'failed',
                    error = $2,
                    completed_at = NOW(),
                    updated_at = NOW()
                WHERE id = $1;
            """
            async with pool.acquire() as conn:
                await conn.execute(query, job_id, error_msg)
            logger.error(f"Job {job_id} failed completely after {current_attempts}/{max_attempts} attempts.")
            # Push terminal event to any WebSocket subscribers
            _publish_job_event(job_id, {"status": "failed", "job_id": job_id, "error": error_msg})

    async def _cleanup_loop(self):
        """
        Periodic cleanup to recover 'ghost' jobs stuck in 'processing' state.
        This handles unexpected worker crashes or database disconnects.
        Ghost jobs that still have attempts remaining are reset to 'pending' with
        a backoff delay; exhausted jobs are marked 'failed'.
        """
        pool = await get_pool()
        while self._running:
            try:
                await asyncio.sleep(60.0)  # Check every 60 seconds

                # Reset stuck processing jobs that have been running for > 25 minutes
                # (job timeout is 20 min, so 5 min buffer for edge cases).
                # Retried ghosts get a 5-minute backoff before re-queuing.
                query = """
                    UPDATE public.jobs
                    SET status     = CASE WHEN attempts < max_attempts THEN 'pending' ELSE 'failed' END,
                        error      = 'Job timed out in processing state (ghost job recovery).',
                        retry_after = CASE WHEN attempts < max_attempts THEN NOW() + interval '5 minutes' ELSE NULL END,
                        updated_at = NOW()
                    WHERE status = 'processing'
                      AND started_at < NOW() - INTERVAL '25 minutes'
                    RETURNING id;
                """
                async with pool.acquire() as conn:
                    rows = await conn.fetch(query)
                    if rows:
                        recovered_ids = [str(r['id']) for r in rows]
                        logger.warning(f"Ghost job recovery: reset or failed stuck jobs: {recovered_ids}")
            except asyncio.CancelledError:
                break
            except Exception as e:
                logger.error(f"Error in ghost job recovery loop: {e}")

# Singleton worker instance
worker = JobQueueWorker()
