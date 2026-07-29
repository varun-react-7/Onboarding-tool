from fastapi import HTTPException
from src.api.system_prompts.service import SystemPromptService
from src.api.system_prompts.model import SystemPromptUpdate

class SystemPromptController:
    @staticmethod
    async def get_system_prompts(page: int = None, limit: int = None):
        try:
            return await SystemPromptService.get_system_prompts(page, limit)
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def update_system_prompt(prompt_id: str, request: SystemPromptUpdate):
        try:
            return await SystemPromptService.update_system_prompt(prompt_id, request.prompt)
        except HTTPException:
            raise
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))
