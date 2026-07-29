from fastapi import APIRouter, Depends, Query
from src.api.artifacts.model import GenerateRequest
from src.api.artifacts.controller import ArtifactController
from src.api.auth.service import AuthService

from fastapi.responses import FileResponse
from fastapi import BackgroundTasks
import os

router = APIRouter()

@router.post("/generate/")
async def generate_artifact(
    request: GenerateRequest,
    background: bool = Query(False, description="Run task asynchronously in background queue and return job_id immediately"),
    user: dict = Depends(AuthService.get_current_user)
):
    return await ArtifactController.generate_artifact(request, user, background)


@router.get("/")
@router.get("/history/")
async def get_artifacts(
    page: int = Query(1, ge=1, description="Page number (1-based)"),
    limit: int = Query(20, ge=1, le=1000, description="Items per page"),
    user: dict = Depends(AuthService.get_current_user)
):
    return await ArtifactController.get_artifacts(page=page, limit=limit)

@router.get("/history/detailed/")
async def get_artifacts_with_ai_breakdown(user: dict = Depends(AuthService.get_current_user)):
    return await ArtifactController.get_artifacts_with_ai_breakdown()

@router.get("/project/{project_id}")
async def get_artifacts_by_project(
    project_id: str,
    page: int = Query(1, ge=1, description="Page number (1-based)"),
    limit: int = Query(10, ge=1, le=1000, description="Items per page"),
    user: dict = Depends(AuthService.get_current_user)
):
    return await ArtifactController.get_artifacts_by_project(project_id, page=page, limit=limit)

@router.get("/project/{project_id}/notes")
async def get_project_notes(project_id: str, user: dict = Depends(AuthService.get_current_user)):
    return await ArtifactController.get_project_notes(project_id)

@router.get("/{artifact_id}/content")
async def get_artifact_content(artifact_id: str, user: dict = Depends(AuthService.get_current_user)):
    return await ArtifactController.get_artifact_content(artifact_id)


@router.get("/{artifact_id}/download")
async def download_artifact_pdf(
    artifact_id: str, 
    background_tasks: BackgroundTasks, 
    user: dict = Depends(AuthService.get_current_user)
):
    file_path, filename = await ArtifactController.download_artifact_pdf(artifact_id)
    background_tasks.add_task(os.remove, file_path)
    return FileResponse(path=file_path, filename=filename, media_type="application/pdf")
