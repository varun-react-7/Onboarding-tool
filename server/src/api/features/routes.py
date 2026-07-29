from fastapi import APIRouter, Depends
from src.api.features.model import FeatureFlagToggle
from src.api.features.controller import FeatureController
from src.api.auth.service import AuthService

router = APIRouter()

@router.get("")
async def get_feature_flags(user: dict = Depends(AuthService.get_current_user)):
    return await FeatureController.get_feature_flags()

@router.post("/toggle")
async def toggle_feature(body: FeatureFlagToggle, user: dict = Depends(AuthService.get_current_user)):
    return await FeatureController.toggle_feature(body, user)
