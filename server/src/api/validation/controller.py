from fastapi import HTTPException
from src.api.validation.service import ValidationService
from src.api.validation.model import ValidationConfigRequest, ValidationConfigUpdateRequest


class ValidationController:

    # ── Configs ───────────────────────────────────────────────────────────────

    @staticmethod
    async def get_validation_configs():
        try:
            return await ValidationService.get_validation_configs()
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def create_validation_config(request: ValidationConfigRequest):
        try:
            data = request.dict(exclude_none=True)
            return await ValidationService.create_validation_config(data)
        except HTTPException:
            raise
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def update_validation_config(config_id: str, request: ValidationConfigUpdateRequest):
        try:
            data = {k: v for k, v in request.dict().items() if v is not None}
            if not data:
                raise HTTPException(status_code=400, detail="No fields to update.")
            return await ValidationService.update_validation_config(config_id, data)
        except HTTPException:
            raise
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def delete_validation_config(config_id: str):
        try:
            return await ValidationService.delete_validation_config(config_id)
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    # ── Run ───────────────────────────────────────────────────────────────────

    @staticmethod
    async def run_project_audit(project_id: str, background: bool = False):
        import asyncio
        import logging
        from src.utils.job_queue import enqueue_job, get_job_status
        from src.database.db import get_pool
        
        logger = logging.getLogger("onboarding_validation_controller")
        logger.info(f"--- API REQUEST: Running validation audit for project '{project_id}' | Background: {background} ---")
        
        try:
            # Check for existing pending/processing validation jobs for this project
            pool = await get_pool()
            async with pool.acquire() as conn:
                existing = await conn.fetchrow(
                    """
                    SELECT id FROM public.jobs
                    WHERE task_type = 'run_validation_audit'
                      AND status IN ('pending', 'processing')
                      AND payload->>'project_id' = $1
                      AND created_at > NOW() - INTERVAL '10 minutes'
                    LIMIT 1
                    """,
                    project_id
                )
            if existing:
                raise HTTPException(
                    status_code=409,
                    detail="A validation run is already in progress for this project."
                )

            payload = {"project_id": project_id}
            job_id = await enqueue_job("run_validation_audit", payload)
            
            if background:
                return {
                    "status": "pending",
                    "job_id": job_id,
                    "message": f"Validation audit for project '{project_id}' enqueued successfully."
                }
                
            # Maintain 100% backward-compatible synchronous wait
            max_wait_seconds = 180
            poll_interval_seconds = 1.0
            elapsed = 0.0
            
            logger.info(f"Waiting synchronously for background validation job {job_id} to finish...")
            while elapsed < max_wait_seconds:
                job = await get_job_status(job_id)
                if not job:
                    raise Exception("Background job record was unexpectedly deleted.")
                    
                if job["status"] == "completed":
                    result = job["result"]
                    logger.info(f"Sync Wait completed for validation job {job_id} successfully.")
                    return result["results"]
                elif job["status"] == "failed":
                    logger.error(f"Sync Wait failed for validation job {job_id}: {job['error']}")
                    raise HTTPException(
                        status_code=500, 
                        detail=f"Background validation failed: {job['error']}"
                    )
                
                await asyncio.sleep(poll_interval_seconds)
                elapsed += poll_interval_seconds
                
            raise HTTPException(
                status_code=504, 
                detail="Validation audit task timed out in the background queue."
            )
        except HTTPException:
            raise
        except Exception as e:
            logger.error(f"Error in run_project_audit controller: {e}")
            raise HTTPException(status_code=500, detail=str(e))


    # ── Results ───────────────────────────────────────────────────────────────

    @staticmethod
    async def get_project_results(project_id: str, latest_only: bool = False):
        try:
            return await ValidationService.get_project_results(project_id, latest_only)
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def get_all_results():
        try:
            return await ValidationService.get_all_results()
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))
