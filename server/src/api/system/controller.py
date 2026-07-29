from fastapi import HTTPException
from src.api.system.service import SystemService
from src.api.system.model import SettingUpdate

class SystemController:
    @staticmethod
    async def get_all_settings():
        try:
            return await SystemService.get_all_settings()
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def get_setting(key: str):
        try:
            return await SystemService.get_setting(key)
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def update_setting(update: SettingUpdate):
        try:
            return await SystemService.update_setting(update.key, update.value)
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def get_ai_logs(limit: int, offset: int):
        try:
            return await SystemService.get_ai_logs(limit, offset)
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def get_ai_stats():
        try:
            return await SystemService.get_ai_stats()
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def get_usage_by_purpose():
        try:
            return await SystemService.get_usage_by_purpose()
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def get_dashboard_stats():
        try:
            return await SystemService.get_dashboard_stats()
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def invalidate_dashboard_cache():
        """POST /api/system/observability/invalidate-cache
        Clears the in-memory dashboard stats cache so the next GET returns
        fresh data from Loki (useful after clearing Loki storage).
        """
        try:
            SystemService.invalidate_cache()
            return {"status": "ok", "message": "Dashboard cache invalidated. Next request will fetch fresh Loki data."}
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))
