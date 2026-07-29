from fastapi import HTTPException
import logging
from src.api.artifacts.service import ArtifactService
from src.api.artifacts.model import GenerateRequest

import asyncio
from src.utils.job_queue import enqueue_job, get_job_status

logger = logging.getLogger("onboarding_artifacts_controller")

class ArtifactController:
    @staticmethod
    async def generate_artifact(request: GenerateRequest, user: dict = None, background: bool = False):
        user_email = user.get("email") if user else "Anonymous"
        logger.info(f"--- API REQUEST: Generating {request.document_type} | User: {user_email} | Background: {background} ---")
        try:
            # Enqueue the job into the database-backed queue
            payload = {
                "document_type": request.document_type,
                "client_id": request.client_id,
                "project_id": request.project_id,
                "manual_notes": request.manual_notes,
                "force_scratch": request.force_scratch or False,
                "is_validation_regeneration": request.is_validation_regeneration or False,
                "user": user
            }
            job_id = await enqueue_job("generate_artifact", payload)

            # If client requested asynchronous execution, return the job ID immediately
            if background:
                return {
                    "status": "pending",
                    "job_id": job_id,
                    "message": f"Artifact generation for '{request.document_type}' enqueued successfully."
                }

            # Otherwise, poll synchronously to maintain 100% backward compatibility.
            # Adaptive interval: poll every 2s for the first 30s (catches quick jobs and
            # early errors fast), then back off to 5s to reduce DB load on long generations.
            max_wait_seconds = 1200  # 20-minute ceiling matching job executor timeout
            poll_interval = 2.0
            elapsed = 0.0

            logger.info(f"Waiting synchronously for background job {job_id} to finish...")
            while elapsed < max_wait_seconds:
                job = await get_job_status(job_id)
                if not job:
                    raise Exception("Background job record was unexpectedly deleted.")

                if job["status"] == "completed":
                    result = job["result"]
                    logger.info(f"Sync wait completed for job {job_id} successfully.")
                    return {
                        "status": "success",
                        "artifact_id": result["artifact_id"],
                        "content": result["content"],
                        "storage_path": result["storage_path"],
                        # change_summary: shape { is_first_generation, added, modified, removed }
                        # Present on every successful generation — consumers may ignore if not needed.
                        "change_summary": result.get("change_summary", {
                            "is_first_generation": True,
                            "added": [],
                            "modified": [],
                            "removed": [],
                        }),
                    }
                elif job["status"] == "failed":
                    logger.error(f"Sync wait failed for job {job_id}: {job['error']}")
                    raise HTTPException(
                        status_code=500,
                        detail=f"Background generation failed: {job['error']}"
                    )

                await asyncio.sleep(poll_interval)
                elapsed += poll_interval

                # Adaptive polling:
                #   0–10s  → 1s   (catch fast jobs / early failures immediately)
                #   10–60s → 2s   (normal generation window)
                #   60s+   → 4s   (long runs — reduce DB pressure without missing
                #                  completion by more than 4s)
                if elapsed >= 60 and poll_interval < 4.0:
                    poll_interval = 4.0
                    logger.debug(f"Job {job_id} still running after 60s — switching to 4s poll.")
                elif elapsed >= 10 and poll_interval < 2.0:
                    poll_interval = 2.0
                    logger.debug(f"Job {job_id} still running after 10s — switching to 2s poll.")
                elif elapsed < 10:
                    poll_interval = 1.0

            raise HTTPException(
                status_code=504,
                detail="Document generation task timed out in the background queue."
            )
        except HTTPException:
            raise
        except Exception as e:
            logger.error(f"Error in generate_artifact controller: {e}")
            raise HTTPException(status_code=500, detail=str(e))


    @staticmethod
    async def get_artifacts(page: int = 1, limit: int = 20):
        try:
            return await ArtifactService.get_artifacts(page=page, limit=limit)
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def get_artifacts_with_ai_breakdown():
        try:
            return await ArtifactService.get_artifacts_with_ai_breakdown()
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def get_artifacts_by_project(project_id: str, page: int = 1, limit: int = 10):
        try:
            return await ArtifactService.get_artifacts_by_project(project_id, page=page, limit=limit)
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def get_project_notes(project_id: str):
        try:
            return await ArtifactService.get_project_notes(project_id)
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def get_artifact_content(artifact_id: str):
        try:
            content = await ArtifactService.get_artifact_content(artifact_id)
            return {"content": content}
        except HTTPException:
            raise
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def download_artifact_pdf(artifact_id: str):
        try:
            return await ArtifactService.download_artifact_pdf(artifact_id)
        except HTTPException:
            raise
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))
