from fastapi import HTTPException
from src.api.features.service import FeatureService
from src.api.features.model import FeatureFlagToggle

class FeatureController:
    @staticmethod
    async def get_feature_flags():
        try:
            return await FeatureService.get_feature_flags()
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def toggle_feature(body: FeatureFlagToggle, user: dict):
        try:
            await FeatureService.require_admin(str(user["id"]))
            return await FeatureService.toggle_feature(body.flag_id, body.is_enabled)
        except HTTPException:
            raise
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))
