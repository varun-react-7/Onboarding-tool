from fastapi import HTTPException, UploadFile, BackgroundTasks
from typing import Optional
import logging
from sqlalchemy.ext.asyncio import AsyncSession
from src.api.clients.service import ClientService
from src.api.clients.model import ClientCreate, ClientUpdate, DocumentCreate, ArtifactGenerateRequest

logger = logging.getLogger("onboarding_clients_controller")

class ClientController:
    @staticmethod
    async def create_client(db: AsyncSession, client: ClientCreate):
        try:
            data = await ClientService.create_client(db, client.dict())
            return {"status": "success", "data": data}
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def update_client(db: AsyncSession, client_id: str, client: ClientUpdate):
        try:
            data = await ClientService.update_client(db, client_id, client.dict(exclude_none=True))
            return {"status": "success", "data": data}
        except HTTPException:
            raise
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def get_client(db: AsyncSession, client_id: str):
        try:
            return await ClientService.get_client(db, client_id)
        except HTTPException:
            raise
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def list_clients(db: AsyncSession):
        try:
            return await ClientService.list_clients(db)
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def delete_client(db: AsyncSession, client_id: str):
        try:
            return await ClientService.delete_client(db, client_id)
        except HTTPException:
            raise
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def add_document(db: AsyncSession, client_id: str, doc: DocumentCreate):
        try:
            data = await ClientService.add_document(db, client_id, doc.dict())
            return {"status": "success", "data": data}
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def upload_file(db: AsyncSession, client_id: str, project_id: Optional[str], file: UploadFile, background_tasks: BackgroundTasks):
        try:
            data = await ClientService.upload_file(db, client_id, project_id, file, background_tasks)
            return {"status": "success", "data": data}
        except Exception as e:
            logger.error(f"Upload error: {e}")
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def generate_artifact(db: AsyncSession, client_id: str, req: ArtifactGenerateRequest):
        try:
            data = await ClientService.generate_artifact(db, client_id, req.artifact_type)
            return {"status": "success", "data": data}
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))
