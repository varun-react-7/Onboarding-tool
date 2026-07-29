from fastapi import HTTPException, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession
from src.api.projects.service import ProjectService
from src.api.projects.model import ProjectCreate, ProjectUpdate

class ProjectController:
    @staticmethod
    async def create_project(db: AsyncSession, project: ProjectCreate):
        try:
            data = await ProjectService.create_project(db, project.dict())
            return {"status": "success", "data": data}
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def update_project(db: AsyncSession, project_id: str, project: ProjectUpdate):
        try:
            data = await ProjectService.update_project(db, project_id, project.dict(exclude_none=True))
            return {"status": "success", "data": data}
        except HTTPException:
            raise
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def list_all_projects(db: AsyncSession):
        try:
            return await ProjectService.list_all_projects(db)
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def list_client_projects(db: AsyncSession, client_id: str):
        try:
            return await ProjectService.list_client_projects(db, client_id)
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def get_project(db: AsyncSession, project_id: str):
        try:
            return await ProjectService.get_project(db, project_id)
        except HTTPException:
            raise
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def delete_project(db: AsyncSession, project_id: str):
        try:
            return await ProjectService.delete_project(db, project_id)
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def get_project_documents(db: AsyncSession, project_id: str):
        try:
            return await ProjectService.get_project_documents(db, project_id)
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def upload_document_for_project(db: AsyncSession, project_id: str, document_type: str, file: UploadFile):
        try:
            data = await ProjectService.upload_document_for_project(db, project_id, document_type, file)
            return {"status": "success", "data": data}
        except HTTPException:
            raise
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))
