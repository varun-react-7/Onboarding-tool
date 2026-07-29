import os
import json
import logging
from fastapi import APIRouter, Depends, UploadFile, File, Query, BackgroundTasks, Form, HTTPException
from fastapi.responses import FileResponse
from typing import Optional

from src.api.auth.service import AuthService
from src.api.contracts.models import (
    CompanyConfigUpdate, ClauseCreate, ClauseUpdate,
    PricingModelCreate, PricingModelUpdate,
    ContractGenerateRequest, ContractStatusUpdate,
)
from src.api.contracts import config_service, service

logger = logging.getLogger("contracts_router")
router = APIRouter()


# ── Company Config ────────────────────────────────────────────────────────────

@router.get("/config")
async def get_company_config(user: dict = Depends(AuthService.get_current_user)):
    return await config_service.get_company_config()


@router.patch("/config")
async def update_company_config(data: CompanyConfigUpdate, user: dict = Depends(AuthService.get_current_user)):
    updates = {k: v for k, v in data.dict().items() if v is not None}
    return await config_service.update_company_config(updates)


@router.post("/config/logo")
async def upload_logo(file: UploadFile = File(...), user: dict = Depends(AuthService.get_current_user)):
    path = await config_service.save_company_logo(file)
    return {"status": "success", "path": path}


@router.post("/config/signature")
async def upload_signature(file: UploadFile = File(...), user: dict = Depends(AuthService.get_current_user)):
    path = await config_service.save_ceo_signature(file)
    return {"status": "success", "path": path}


@router.post("/config/generate-signature")
async def generate_signature(user: dict = Depends(AuthService.get_current_user)):
    cfg = await config_service.get_company_config()
    ceo_name = cfg.get("contract_ceo_name", "")
    if not ceo_name:
        from fastapi import HTTPException
        raise HTTPException(status_code=422, detail="CEO name not configured.")
    b64 = await config_service.generate_ceo_signature_from_name(ceo_name)
    return {"status": "success", "signature_base64": b64}


@router.get("/config/signature-preview")
async def signature_preview(user: dict = Depends(AuthService.get_current_user)):
    b64 = await config_service.get_signature_preview()
    return {"signature_base64": b64}


@router.get("/config/logo-preview")
async def logo_preview(user: dict = Depends(AuthService.get_current_user)):
    b64 = await config_service.get_logo_preview()
    return {"logo_base64": b64}


# ── Global Letterhead ────────────────────────────────────────────────────────────────

@router.get("/config/letterhead-status")
async def letterhead_status(user: dict = Depends(AuthService.get_current_user)):
    """Return info about the currently saved global letterhead, or null."""
    return {"letterhead": config_service.get_global_letterhead_status()}


@router.post("/config/letterhead")
async def upload_global_letterhead(
    letterhead: UploadFile = File(...),
    user: dict = Depends(AuthService.get_current_user),
):
    """Upload (or replace) the company-wide letterhead file."""
    filename = letterhead.filename or ""
    ext = os.path.splitext(filename)[1].lower()
    if ext not in (".pdf", ".docx"):
        raise HTTPException(status_code=422, detail="Letterhead must be a PDF or DOCX file.")
    file_bytes = await letterhead.read()
    if len(file_bytes) > 20 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Letterhead file must be under 20 MB.")
    meta = await config_service.save_global_letterhead(file_bytes, filename)
    return {"status": "success", "letterhead": {"filename": meta["filename"], "size_bytes": meta["size_bytes"]}}


@router.delete("/config/letterhead")
async def delete_global_letterhead(user: dict = Depends(AuthService.get_current_user)):
    """Remove the global letterhead."""
    config_service.delete_global_letterhead()
    return {"status": "deleted"}


# ── Clauses ───────────────────────────────────────────────────────────────────

@router.get("/clauses")
async def list_clauses(
    category: Optional[str] = None,
    is_required: Optional[bool] = None,
    user: dict = Depends(AuthService.get_current_user),
):
    return await config_service.list_clauses(category=category, is_required=is_required)


@router.post("/clauses")
async def create_clause(data: ClauseCreate, user: dict = Depends(AuthService.get_current_user)):
    return await config_service.create_clause(data.dict(), user_id=str(user["id"]))


@router.patch("/clauses/{clause_id}")
async def update_clause(clause_id: str, data: ClauseUpdate, user: dict = Depends(AuthService.get_current_user)):
    return await config_service.update_clause(clause_id, data.dict(exclude_none=True))


@router.delete("/clauses/{clause_id}")
async def delete_clause(clause_id: str, user: dict = Depends(AuthService.get_current_user)):
    return await config_service.delete_clause(clause_id)


# ── Pricing Models ────────────────────────────────────────────────────────────

@router.get("/pricing")
async def list_pricing(user: dict = Depends(AuthService.get_current_user)):
    return await config_service.list_pricing_models()


@router.post("/pricing")
async def create_pricing(data: PricingModelCreate, user: dict = Depends(AuthService.get_current_user)):
    return await config_service.create_pricing_model(data.dict(), user_id=str(user["id"]))


@router.patch("/pricing/{model_id}")
async def update_pricing(model_id: str, data: PricingModelUpdate, user: dict = Depends(AuthService.get_current_user)):
    return await config_service.update_pricing_model(model_id, data.dict(exclude_none=True))


@router.patch("/pricing/{model_id}/set-default")
async def set_default_pricing(model_id: str, user: dict = Depends(AuthService.get_current_user)):
    return await config_service.set_default_pricing_model(model_id)


@router.delete("/pricing/{model_id}")
async def delete_pricing(model_id: str, user: dict = Depends(AuthService.get_current_user)):
    return await config_service.delete_pricing_model(model_id)


# ── Contract Generation ───────────────────────────────────────────────────────

@router.post("/generate")
async def generate_contract(req: ContractGenerateRequest, user: dict = Depends(AuthService.get_current_user)):
    return await service.generate_contract(req.dict(), user_id=str(user["id"]))


@router.post("/generate-with-letterhead")
async def generate_contract_with_letterhead(
    contract_data: str = Form(..., description="JSON string of ContractGenerateRequest"),
    letterhead: UploadFile = File(..., description="Letterhead file (.pdf or .docx)"),
    user: dict = Depends(AuthService.get_current_user),
):
    """
    Generate a contract with a custom client letterhead as the page background.

    Accepts a multipart/form-data request with:
      - contract_data: JSON string matching ContractGenerateRequest schema
      - letterhead:    PDF or DOCX file whose first page becomes the background
    """
    # Validate file type
    filename = letterhead.filename or ""
    ext = os.path.splitext(filename)[1].lower()
    if ext not in (".pdf", ".docx"):
        raise HTTPException(
            status_code=422,
            detail="Letterhead must be a PDF (.pdf) or Word document (.docx) file."
        )

    # Parse request JSON
    try:
        req_dict = json.loads(contract_data)
        req = ContractGenerateRequest(**req_dict)
    except (json.JSONDecodeError, Exception) as exc:
        raise HTTPException(status_code=422, detail=f"Invalid contract_data JSON: {exc}")

    # Save letterhead to disk
    from src.utils.letterhead_processor import save_letterhead
    file_bytes = await letterhead.read()
    if len(file_bytes) > 20 * 1024 * 1024:  # 20 MB limit
        raise HTTPException(status_code=413, detail="Letterhead file must be under 20 MB.")

    letterhead_path = save_letterhead(file_bytes, filename)

    return await service.generate_contract(
        req.dict(),
        user_id=str(user["id"]),
        letterhead_path=letterhead_path,
    )


@router.get("/")
async def list_contracts(
    project_id: Optional[str] = Query(None),
    user: dict = Depends(AuthService.get_current_user),
):
    return await service.list_contracts(project_id=project_id)


@router.get("/{contract_id}")
async def get_contract(contract_id: str, user: dict = Depends(AuthService.get_current_user)):
    return await service.get_contract(contract_id)


@router.patch("/{contract_id}/status")
async def update_status(contract_id: str, data: ContractStatusUpdate, user: dict = Depends(AuthService.get_current_user)):
    return await service.update_contract_status(contract_id, data.status)


@router.get("/{contract_id}/download")
async def download_contract(
    contract_id: str,
    fmt: str = Query("docx", pattern="^(docx|pdf)$"),
    background_tasks: BackgroundTasks = BackgroundTasks(),
    user: dict = Depends(AuthService.get_current_user),
):
    file_path, filename, media_type, delete_after = await service.download_contract(contract_id, fmt)
    if delete_after:
        background_tasks.add_task(os.remove, file_path)
    return FileResponse(
        path=file_path,
        filename=filename,
        media_type=media_type,
        background=background_tasks,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.delete("/{contract_id}")
async def delete_contract(contract_id: str, user: dict = Depends(AuthService.get_current_user)):
    return await service.delete_contract(contract_id)
