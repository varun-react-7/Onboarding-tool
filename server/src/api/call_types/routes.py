from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from src.database.orm import get_db
from src.api.call_types.model import (
    CallTypeCreate, CallTypeUpdate,
    CallTypeParameterCreate, CallTypeParameterUpdate
)
from src.api.call_types.controller import CallTypeController
from src.api.auth.service import AuthService

router = APIRouter()

# ─── Call Types ──────────────────────────────────────────────────────────────

@router.get("/")
async def list_call_types(
    db: AsyncSession = Depends(get_db),
    user: dict = Depends(AuthService.get_current_user)
):
    return await CallTypeController.list_call_types(db)

@router.post("/")
async def create_call_type(
    request: CallTypeCreate,
    db: AsyncSession = Depends(get_db),
    user: dict = Depends(AuthService.get_current_user)
):
    return await CallTypeController.create_call_type(db, request)

@router.get("/{call_type_id}")
async def get_call_type(
    call_type_id: str,
    db: AsyncSession = Depends(get_db),
    user: dict = Depends(AuthService.get_current_user)
):
    return await CallTypeController.get_call_type(db, call_type_id)

@router.put("/{call_type_id}")
async def update_call_type(
    call_type_id: str,
    request: CallTypeUpdate,
    db: AsyncSession = Depends(get_db),
    user: dict = Depends(AuthService.get_current_user)
):
    return await CallTypeController.update_call_type(db, call_type_id, request)

@router.delete("/{call_type_id}")
async def delete_call_type(
    call_type_id: str,
    db: AsyncSession = Depends(get_db),
    user: dict = Depends(AuthService.get_current_user)
):
    return await CallTypeController.delete_call_type(db, call_type_id)

# ─── Parameters ──────────────────────────────────────────────────────────────

@router.get("/{call_type_id}/parameters")
async def list_parameters(
    call_type_id: str,
    db: AsyncSession = Depends(get_db),
    user: dict = Depends(AuthService.get_current_user)
):
    return await CallTypeController.list_parameters(db, call_type_id)

@router.post("/{call_type_id}/parameters")
async def create_parameter(
    call_type_id: str,
    request: CallTypeParameterCreate,
    db: AsyncSession = Depends(get_db),
    user: dict = Depends(AuthService.get_current_user)
):
    return await CallTypeController.create_parameter(db, call_type_id, request)

@router.put("/parameters/{parameter_id}")
async def update_parameter(
    parameter_id: str,
    request: CallTypeParameterUpdate,
    db: AsyncSession = Depends(get_db),
    user: dict = Depends(AuthService.get_current_user)
):
    return await CallTypeController.update_parameter(db, parameter_id, request)

@router.delete("/parameters/{parameter_id}")
async def delete_parameter(
    parameter_id: str,
    db: AsyncSession = Depends(get_db),
    user: dict = Depends(AuthService.get_current_user)
):
    return await CallTypeController.delete_parameter(db, parameter_id)

# ─── Analysis ────────────────────────────────────────────────────────────────

@router.get("/analysis/project/{project_id}")
async def get_project_analysis(
    project_id: str,
    db: AsyncSession = Depends(get_db),
    user: dict = Depends(AuthService.get_current_user)
):
    return await CallTypeController.get_analysis_for_project(db, project_id)

@router.get("/analysis/document/{document_id}")
async def get_document_analysis(
    document_id: str,
    db: AsyncSession = Depends(get_db),
    user: dict = Depends(AuthService.get_current_user)
):
    return await CallTypeController.get_analysis_for_document(db, document_id)

@router.post("/analysis/document/{document_id}/run")
async def run_analysis(
    document_id: str,
    project_id: str,
    db: AsyncSession = Depends(get_db),
    user: dict = Depends(AuthService.get_current_user)
):
    return await CallTypeController.run_transcript_analysis(db, document_id, project_id)
