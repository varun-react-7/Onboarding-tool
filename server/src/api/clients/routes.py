from fastapi import APIRouter, UploadFile, File, Depends, HTTPException, BackgroundTasks
from typing import Optional
from sqlalchemy.ext.asyncio import AsyncSession
from src.database.orm import get_db
from src.api.clients.model import ClientCreate, ClientUpdate, DocumentCreate, ArtifactGenerateRequest
from src.api.clients.controller import ClientController
from src.api.auth.service import AuthService
from src.database.db import get_max_upload_bytes

router = APIRouter()

@router.post("/")
async def create_client(
    client: ClientCreate,
    db: AsyncSession = Depends(get_db),
    user: dict = Depends(AuthService.get_current_user)
):
    return await ClientController.create_client(db, client)

@router.patch("/{client_id}")
async def update_client(
    client_id: str,
    data: ClientUpdate,
    db: AsyncSession = Depends(get_db),
    user: dict = Depends(AuthService.get_current_user)
):
    return await ClientController.update_client(db, client_id, data)

@router.get("/{client_id}")
async def get_client(
    client_id: str,
    db: AsyncSession = Depends(get_db),
    user: dict = Depends(AuthService.get_current_user)
):
    return await ClientController.get_client(db, client_id)

@router.get("/")
async def list_clients(
    db: AsyncSession = Depends(get_db),
    user: dict = Depends(AuthService.get_current_user)
):
    return await ClientController.list_clients(db)

@router.delete("/{client_id}")
async def delete_client_route(
    client_id: str,
    db: AsyncSession = Depends(get_db),
    user: dict = Depends(AuthService.get_current_user)
):
    return await ClientController.delete_client(db, client_id)

@router.post("/{client_id}/documents")
async def add_document(
    client_id: str,
    doc: DocumentCreate,
    db: AsyncSession = Depends(get_db),
    user: dict = Depends(AuthService.get_current_user)
):
    return await ClientController.add_document(db, client_id, doc)

@router.post("/{client_id}/upload")
async def upload_file(
    client_id: str,
    background_tasks: BackgroundTasks,
    project_id: Optional[str] = None,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    user: dict = Depends(AuthService.get_current_user),
):
    # Enforce file size limit from MAX_UPLOAD_SIZE_MB env var (default 10 MB).
    # Read limit+1 bytes: receiving more than limit means the file is too large.
    # Rewind with seek(0) so service.py gets the full content unchanged.
    max_bytes = get_max_upload_bytes()
    chunk = await file.read(max_bytes + 1)
    if len(chunk) > max_bytes:
        limit_mb = max_bytes / (1024 * 1024)
        raise HTTPException(
            status_code=413,
            detail=f"File too large. Maximum allowed size is {limit_mb:.0f} MB.",
        )
    await file.seek(0)
    return await ClientController.upload_file(db, client_id, project_id, file, background_tasks)

@router.post("/{client_id}/generate-artifact")
async def generate_artifact(
    client_id: str,
    req: ArtifactGenerateRequest,
    db: AsyncSession = Depends(get_db),
    user: dict = Depends(AuthService.get_current_user)
):
    return await ClientController.generate_artifact(db, client_id, req)
