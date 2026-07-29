from typing import List, Dict, Any, Optional
from src.database.db import get_records, insert_record, delete_record, get_pool
from src.utils.security import encrypt_api_key, mask_api_key

class AgentService:
    @staticmethod
    async def get_agents(page: Optional[int] = None, limit: Optional[int] = None) -> Any:
        agents_data = await get_records("ai_agents")
        
        def get_sort_key(agent):
            val = agent.get("created_at")
            if val is not None:
                if hasattr(val, "isoformat"):
                    return val.isoformat()
                return str(val)
            return str(agent.get("id") or "")

        agents_sorted = sorted(agents_data, key=get_sort_key, reverse=True)
        
        items_mapped = [
            {
                "id": str(agent["id"]),
                "name": agent["name"],
                "model": agent["model"],
                "apiKey": mask_api_key(agent["api_key"]),
                "inputTokenCostPerMillion": float(agent.get("input_token_cost_per_million") or 0.0),
                "outputTokenCostPerMillion": float(agent.get("output_token_cost_per_million") or 0.0)
            } for agent in agents_sorted
        ]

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
    async def create_agent(agent_data: Dict[str, Any]) -> Dict[str, Any]:
        new_agent = await insert_record("ai_agents", {
            "name": agent_data["name"],
            "model": agent_data["model"],
            "api_key": encrypt_api_key(agent_data["apiKey"]),
            "input_token_cost_per_million": agent_data.get("inputTokenCostPerMillion", 0.0),
            "output_token_cost_per_million": agent_data.get("outputTokenCostPerMillion", 0.0)
        })
        return {"status": "success", "id": str(new_agent["id"])}

    @staticmethod
    async def update_agent(agent_id: str, agent_data: Dict[str, Any]):
        api_key = agent_data["apiKey"]
        if api_key and ("****" in api_key or "..." in api_key):
            # API key wasn't modified (masked key sent back). Retrieve original encrypted key.
            from src.database.db import get_record_by_id
            existing = await get_record_by_id("ai_agents", agent_id)
            if existing:
                api_key = existing["api_key"]
        
        # Ensure the key is always encrypted (in case it was decrypted by get_record_by_id)
        api_key = encrypt_api_key(api_key)

        pool = await get_pool()
        query = """
            UPDATE ai_agents 
            SET name = $1, model = $2, api_key = $3, 
                input_token_cost_per_million = $4, output_token_cost_per_million = $5
            WHERE id = $6
        """
        async with pool.acquire() as conn:
            await conn.execute(
                query, 
                agent_data["name"], 
                agent_data["model"], 
                api_key, 
                agent_data.get("inputTokenCostPerMillion", 0.0), 
                agent_data.get("outputTokenCostPerMillion", 0.0), 
                agent_id
            )
        return {"status": "success"}

    @staticmethod
    async def delete_agent(agent_id: str):
        await delete_record("ai_agents", agent_id)
        return {"status": "success"}
