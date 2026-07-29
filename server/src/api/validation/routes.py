from fastapi import APIRouter, Depends, Query
from src.api.validation.model import ValidationConfigRequest, ValidationConfigUpdateRequest
from src.api.validation.controller import ValidationController
from src.api.auth.service import AuthService

router = APIRouter()

# ── Configs ───────────────────────────────────────────────────────────────────

@router.get("/configs/")
async def get_validation_configs(user: dict = Depends(AuthService.get_current_user)):
    return await ValidationController.get_validation_configs()

@router.post("/configs/")
async def create_validation_config(
    request: ValidationConfigRequest,
    user: dict = Depends(AuthService.get_current_user)
):
    return await ValidationController.create_validation_config(request)

@router.put("/configs/{config_id}")
async def update_validation_config(
    config_id: str,
    request: ValidationConfigUpdateRequest,
    user: dict = Depends(AuthService.get_current_user)
):
    return await ValidationController.update_validation_config(config_id, request)

@router.delete("/configs/{config_id}")
async def delete_validation_config(
    config_id: str,
    user: dict = Depends(AuthService.get_current_user)
):
    return await ValidationController.delete_validation_config(config_id)

# ── Run audit ─────────────────────────────────────────────────────────────────

@router.post("/project/{project_id}/run")
async def run_project_audit(
    project_id: str,
    background: bool = Query(False, description="Run validation audit asynchronously in background queue and return job_id immediately"),
    user: dict = Depends(AuthService.get_current_user)
):
    return await ValidationController.run_project_audit(project_id, background)


# ── Results ───────────────────────────────────────────────────────────────────

@router.get("/project/{project_id}/results")
async def get_project_results(
    project_id: str,
    latest_only: bool = Query(False, description="Return only the most recent run"),
    user: dict = Depends(AuthService.get_current_user)
):
    return await ValidationController.get_project_results(project_id, latest_only)

@router.get("/results/all")
async def get_all_results(user: dict = Depends(AuthService.get_current_user)):
    return await ValidationController.get_all_results()

# ── Legacy endpoints (backward compat) ────────────────────────────────────────

@router.get("/results/{client_id}")
async def get_validation_results_by_client(
    client_id: str,
    user: dict = Depends(AuthService.get_current_user)
):
    """Legacy endpoint — kept for backward compatibility."""
    from src.database.db import get_pool
    pool = await get_pool()
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            "SELECT * FROM validation_results WHERE client_id = $1 ORDER BY created_at DESC",
            client_id
        )
    return [dict(r) for r in rows]
