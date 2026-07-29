from typing import List, Dict, Any, Optional
from src.database.db import get_pool
from fastapi import HTTPException

class SystemPromptService:
    @staticmethod
    async def get_system_prompts(page: Optional[int] = None, limit: Optional[int] = None) -> Any:
        pool = await get_pool()
        query = "SELECT id, purpose, label, prompt, description, created_at, updated_at FROM public.system_prompts ORDER BY label ASC"
        async with pool.acquire() as conn:
            rows = await conn.fetch(query)
            items_mapped = [dict(row) for row in rows]
            
        if page is not None and limit is not None:
            total = len(items_mapped)
            start = (page - 1) * limit
            end = start + limit
            sliced_items = items_mapped[start:end]
            pages = (total + limit - 1) // limit if limit > 0 else 0
            return {
                "items": sliced_items,
                "total": total,
                "page": page,
                "limit": limit,
                "pages": pages
            }
            
        return items_mapped

    @staticmethod
    async def update_system_prompt(prompt_id: str, prompt: str) -> Dict[str, Any]:
        pool = await get_pool()
        query = "UPDATE public.system_prompts SET prompt = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2::uuid RETURNING *"
        async with pool.acquire() as conn:
            row = await conn.fetchrow(query, prompt, prompt_id)
            if not row:
                raise HTTPException(status_code=404, detail="Prompt not found")
            return dict(row)
