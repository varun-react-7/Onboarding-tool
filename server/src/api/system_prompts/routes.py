from fastapi import APIRouter, Depends, Query
from typing import Optional
from src.api.system_prompts.model import SystemPromptUpdate
from src.api.system_prompts.controller import SystemPromptController
from src.api.auth.service import AuthService

router = APIRouter()

@router.get("/")
@router.get("")
async def get_system_prompts(
    page: Optional[int] = Query(None),
    limit: Optional[int] = Query(None),
    user: dict = Depends(AuthService.get_current_user)
):
    return await SystemPromptController.get_system_prompts(page, limit)

@router.put("/{prompt_id}")
async def update_system_prompt(prompt_id: str, request: SystemPromptUpdate, user: dict = Depends(AuthService.get_current_user)):
    return await SystemPromptController.update_system_prompt(prompt_id, request)
