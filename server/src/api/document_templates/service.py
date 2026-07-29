from typing import List, Dict, Any, Optional
from fastapi import HTTPException
from src.database.db import get_records, insert_record, delete_record, get_pool

class DocumentTemplateService:
    @staticmethod
    async def get_templates(page: Optional[int] = None, limit: Optional[int] = None) -> Any:
        templates_data = await get_records("document_templates")
        
        def get_sort_key(t):
            val = t.get("created_at")
            if val is not None:
                if hasattr(val, "isoformat"):
                    return val.isoformat()
                return str(val)
            return str(t.get("id") or "")

        sorted_data = sorted(templates_data, key=get_sort_key, reverse=True)
        
        if page is not None and limit is not None:
            total = len(sorted_data)
            start = (page - 1) * limit
            end = start + limit
            items = sorted_data[start:end]
            pages = (total + limit - 1) // limit if limit > 0 else 0
            return {
                "items": items,
                "total": total,
                "page": page,
                "limit": limit,
                "pages": pages
            }
            
        return sorted_data

    @staticmethod
    async def create_template(template_data: Dict[str, Any]) -> Dict[str, Any]:
        agent_id = template_data.get("agent_id")
        if agent_id == "":
            agent_id = None
        return await insert_record("document_templates", {
            "name": template_data["name"],
            "description": template_data["description"],
            "prompt": template_data["prompt"],
            "agent_id": agent_id
        })

    @staticmethod
    async def update_template(template_id: str, template_data: Dict[str, Any]):
        agent_id = template_data.get("agent_id")
        if agent_id == "":
            agent_id = None
        pool = await get_pool()
        query = """
            UPDATE document_templates 
            SET name = $1, description = $2, prompt = $3, agent_id = $4
            WHERE id = $5
            RETURNING *
        """
        async with pool.acquire() as conn:
            row = await conn.fetchrow(
                query,
                template_data["name"],
                template_data["description"],
                template_data["prompt"],
                agent_id,
                template_id
            )
        if not row:
            raise HTTPException(status_code=404, detail="Document template not found")
        return dict(row)

    @staticmethod
    async def delete_template(template_id: str):
        await delete_record("document_templates", template_id)
        return {"status": "success"}
