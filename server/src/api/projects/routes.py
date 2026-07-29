from fastapi import APIRouter, Depends, UploadFile, File, Form, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from src.database.orm import get_db
from src.api.projects.model import ProjectCreate, ProjectUpdate
from src.api.projects.controller import ProjectController
from src.api.auth.service import AuthService
from src.database.db import get_max_upload_bytes

router = APIRouter()

@router.post("/")
async def create_project(
    project: ProjectCreate,
    db: AsyncSession = Depends(get_db),
    user: dict = Depends(AuthService.get_current_user)
):
    return await ProjectController.create_project(db, project)

@router.patch("/{project_id}")
async def update_project(
    project_id: str,
    data: ProjectUpdate,
    db: AsyncSession = Depends(get_db),
    user: dict = Depends(AuthService.get_current_user)
):
    return await ProjectController.update_project(db, project_id, data)

@router.get("/")
async def list_all_projects(
    db: AsyncSession = Depends(get_db),
    user: dict = Depends(AuthService.get_current_user)
):
    return await ProjectController.list_all_projects(db)

@router.get("/client/{client_id}")
async def list_client_projects(
    client_id: str,
    db: AsyncSession = Depends(get_db),
    user: dict = Depends(AuthService.get_current_user)
):
    return await ProjectController.list_client_projects(db, client_id)

@router.get("/{project_id}")
async def get_project(
    project_id: str,
    db: AsyncSession = Depends(get_db),
    user: dict = Depends(AuthService.get_current_user)
):
    return await ProjectController.get_project(db, project_id)

@router.delete("/{project_id}")
async def delete_project_route(
    project_id: str,
    db: AsyncSession = Depends(get_db),
    user: dict = Depends(AuthService.get_current_user)
):
    return await ProjectController.delete_project(db, project_id)

@router.get("/{project_id}/documents")
async def get_project_documents(
    project_id: str,
    db: AsyncSession = Depends(get_db),
    user: dict = Depends(AuthService.get_current_user)
):
    return await ProjectController.get_project_documents(db, project_id)

@router.post("/{project_id}/upload-document")
async def upload_document_for_project(
    project_id: str,
    document_type: str = Form(...),
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    user: dict = Depends(AuthService.get_current_user),
):
    # Enforce file size limit from MAX_UPLOAD_SIZE_MB env var (default 10 MB).
    # We read up to limit+1 bytes: if we get more than limit bytes back the
    # upload is too large and we reject it immediately — without buffering the
    # entire file into memory first.
    max_bytes = get_max_upload_bytes()
    chunk = await file.read(max_bytes + 1)
    if len(chunk) > max_bytes:
        limit_mb = max_bytes / (1024 * 1024)
        raise HTTPException(
            status_code=413,
            detail=f"File too large. Maximum allowed size is {limit_mb:.0f} MB.",
        )
    # Rewind so service.py can call file.read() and get the full content.
    await file.seek(0)
    return await ProjectController.upload_document_for_project(db, project_id, document_type, file)
