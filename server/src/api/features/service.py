from typing import List, Dict, Any
from src.database.db import get_pool
from fastapi import HTTPException

class FeatureService:
    @staticmethod
    async def require_admin(user_id: str):
        pool = await get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow("""
                SELECT 1 FROM user_roles ur 
                JOIN roles r ON ur.role_id = r.id 
                WHERE ur.user_id = $1 AND r.name = 'Admin'
            """, user_id)
            if not row:
                raise HTTPException(status_code=403, detail="Admin required")

    @staticmethod
    async def get_feature_flags() -> List[Dict[str, Any]]:
        pool = await get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch("SELECT id, key, label, description, is_enabled FROM feature_flags WHERE is_enabled = true ORDER BY label ASC")
            return [dict(row) for row in rows]

    @staticmethod
    async def toggle_feature(flag_id: str, is_enabled: bool):
        pool = await get_pool()
        async with pool.acquire() as conn:
            await conn.execute("""
                UPDATE feature_flags 
                SET is_enabled = $1, updated_at = NOW() 
                WHERE id = $2
            """, is_enabled, flag_id)
        return {"status": "success"}
