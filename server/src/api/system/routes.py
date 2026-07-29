from fastapi import APIRouter, Depends
from src.api.system.model import SettingUpdate
from src.api.system.controller import SystemController
from src.api.auth.service import AuthService

router = APIRouter()

@router.get("/settings/")
async def get_all_settings(user: dict = Depends(AuthService.get_current_user)):
    return await SystemController.get_all_settings()

@router.get("/settings/{key}")
async def get_setting(key: str, user: dict = Depends(AuthService.get_current_user)):
    return await SystemController.get_setting(key)

@router.post("/settings/")
async def update_setting(update: SettingUpdate, user: dict = Depends(AuthService.get_current_user)):
    return await SystemController.update_setting(update)

@router.get("/observability/logs")
async def get_ai_logs(limit: int = 50, offset: int = 0, user: dict = Depends(AuthService.get_current_user)):
    return await SystemController.get_ai_logs(limit, offset)

@router.get("/observability/stats")
async def get_ai_stats(user: dict = Depends(AuthService.get_current_user)):
    return await SystemController.get_ai_stats()

@router.get("/observability/usage-by-purpose")
async def get_usage_by_purpose(user: dict = Depends(AuthService.get_current_user)):
    return await SystemController.get_usage_by_purpose()

@router.get("/observability/dashboard-stats")
async def get_dashboard_stats(user: dict = Depends(AuthService.get_current_user)):
    return await SystemController.get_dashboard_stats()

@router.post("/observability/invalidate-cache")
async def invalidate_dashboard_cache(user: dict = Depends(AuthService.get_current_user)):
    return await SystemController.invalidate_dashboard_cache()
