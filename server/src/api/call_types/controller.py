from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from src.api.call_types.service import CallTypeService
from src.api.call_types.model import (
    CallTypeCreate, CallTypeUpdate,
    CallTypeParameterCreate, CallTypeParameterUpdate
)


class CallTypeController:

    # ─── Call Types ───────────────────────────────────────────────────────────

    @staticmethod
    async def list_call_types(db: AsyncSession):
        try:
            return await CallTypeService.list_call_types(db)
        except HTTPException:
            raise
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def get_call_type(db: AsyncSession, call_type_id: str):
        try:
            return await CallTypeService.get_call_type(db, call_type_id)
        except HTTPException:
            raise
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def create_call_type(db: AsyncSession, request: CallTypeCreate):
        try:
            return await CallTypeService.create_call_type(db, request.dict())
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def update_call_type(db: AsyncSession, call_type_id: str, request: CallTypeUpdate):
        try:
            return await CallTypeService.update_call_type(db, call_type_id, request.dict(exclude_none=True))
        except HTTPException:
            raise
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def delete_call_type(db: AsyncSession, call_type_id: str):
        try:
            return await CallTypeService.delete_call_type(db, call_type_id)
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    # ─── Parameters ───────────────────────────────────────────────────────────

    @staticmethod
    async def list_parameters(db: AsyncSession, call_type_id: str):
        try:
            return await CallTypeService.list_parameters(db, call_type_id)
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def create_parameter(db: AsyncSession, call_type_id: str, request: CallTypeParameterCreate):
        try:
            return await CallTypeService.create_parameter(db, call_type_id, request.dict())
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def update_parameter(db: AsyncSession, parameter_id: str, request: CallTypeParameterUpdate):
        try:
            return await CallTypeService.update_parameter(db, parameter_id, request.dict(exclude_none=True))
        except HTTPException:
            raise
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def delete_parameter(db: AsyncSession, parameter_id: str):
        try:
            return await CallTypeService.delete_parameter(db, parameter_id)
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    # ─── Analysis ─────────────────────────────────────────────────────────────

    @staticmethod
    async def get_analysis_for_project(db: AsyncSession, project_id: str):
        try:
            return await CallTypeService.get_analysis_for_project(project_id)
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def get_analysis_for_document(db: AsyncSession, document_id: str):
        try:
            return await CallTypeService.get_analysis_for_document(document_id)
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def run_transcript_analysis(db: AsyncSession, document_id: str, project_id: str):
        try:
            return await CallTypeService.run_transcript_analysis(document_id, project_id)
        except HTTPException:
            raise
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))
