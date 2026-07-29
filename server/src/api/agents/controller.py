from fastapi import HTTPException
from src.api.agents.service import AgentService
from src.api.agents.model import Agent

class AgentController:
    @staticmethod
    async def get_agents(page: int = None, limit: int = None):
        try:
            return await AgentService.get_agents(page, limit)
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def create_agent(agent: Agent):
        try:
            return await AgentService.create_agent(agent.dict())
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def update_agent(agent_id: str, agent: Agent):
        try:
            return await AgentService.update_agent(agent_id, agent.dict())
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def delete_agent(agent_id: str):
        try:
            return await AgentService.delete_agent(agent_id)
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))
