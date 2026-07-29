from fastapi import APIRouter, HTTPException, Depends, Query
from typing import Optional
from src.utils.job_queue import get_job_status, get_pool
from src.api.auth.service import AuthService
from src.database.db import get_pool

router = APIRouter()


@router.get("/")
async def list_jobs(
    status: Optional[str] = Query(None, description="Filter by status: pending, processing, completed, failed"),
    limit: int = Query(50, ge=1, le=200, description="Max number of jobs to return"),
    user: dict = Depends(AuthService.get_current_user),
):
    """
    List recent jobs, optionally filtered by status.
    Returns newest jobs first.
    """
    pool = await get_pool()

    if status:
        query = """
            SELECT id, task_type, status, attempts, max_attempts, error,
                   locked_at, started_at, completed_at, retry_after, created_at, updated_at
            FROM public.jobs
            WHERE status = $1
            ORDER BY created_at DESC
            LIMIT $2;
        """
        args = (status, limit)
    else:
        query = """
            SELECT id, task_type, status, attempts, max_attempts, error,
                   locked_at, started_at, completed_at, retry_after, created_at, updated_at
            FROM public.jobs
            ORDER BY created_at DESC
            LIMIT $1;
        """
        args = (limit,)

    async with pool.acquire() as conn:
        rows = await conn.fetch(query, *args)
        return [dict(r) for r in rows]


@router.get("/{job_id}")
async def get_job(job_id: str, user: dict = Depends(AuthService.get_current_user)):
    """
    Get the current status, attempts, results, or error logs for a background job.
    """
    job = await get_job_status(job_id)
    if not job:
        raise HTTPException(status_code=404, detail=f"Job with ID '{job_id}' not found.")

    return {
        "id": job["id"],
        "task_type": job["task_type"],
        "status": job["status"],
        "attempts": job["attempts"],
        "max_attempts": job["max_attempts"],
        "result": job["result"],
        "error": job["error"],
        "locked_at": job.get("locked_at"),
        "started_at": job.get("started_at"),
        "retry_after": job.get("retry_after"),
        "created_at": job["created_at"],
        "completed_at": job["completed_at"],
    }


@router.post("/{job_id}/retry")
async def retry_job(job_id: str, user: dict = Depends(AuthService.get_current_user)):
    """
    Manually reset a failed (or stuck) job back to pending so it will be re-claimed
    on the next worker poll cycle. Clears the error, resets attempts to 0, and sets
    retry_after to NOW() so it is eligible immediately.
    """
    pool = await get_pool()

    async with pool.acquire() as conn:
        row = await conn.fetchrow("SELECT status FROM public.jobs WHERE id = $1;", job_id)
        if not row:
            raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found.")
        if row["status"] not in ("failed", "processing"):
            raise HTTPException(
                status_code=400,
                detail=f"Only failed or stuck processing jobs can be retried. Current status: '{row['status']}'."
            )

        await conn.execute("""
            UPDATE public.jobs
            SET status      = 'pending',
                attempts    = 0,
                error       = NULL,
                retry_after = NOW(),
                locked_at   = NULL,
                started_at  = NULL,
                completed_at = NULL,
                updated_at  = NOW()
            WHERE id = $1;
        """, job_id)

    return {"message": f"Job '{job_id}' has been reset to pending and will be retried shortly."}


@router.delete("/{job_id}")
async def cancel_job(job_id: str, user: dict = Depends(AuthService.get_current_user)):
    """
    Cancel a pending job so it will not be picked up by the worker.
    Only pending jobs can be cancelled — processing jobs cannot be interrupted this way.
    """
    pool = await get_pool()

    async with pool.acquire() as conn:
        row = await conn.fetchrow("SELECT status FROM public.jobs WHERE id = $1;", job_id)
        if not row:
            raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found.")
        if row["status"] != "pending":
            raise HTTPException(
                status_code=400,
                detail=f"Only pending jobs can be cancelled. Current status: '{row['status']}'."
            )

        await conn.execute("""
            UPDATE public.jobs
            SET status       = 'cancelled',
                completed_at = NOW(),
                updated_at   = NOW()
            WHERE id = $1;
        """, job_id)

    return {"message": f"Job '{job_id}' has been cancelled."}
