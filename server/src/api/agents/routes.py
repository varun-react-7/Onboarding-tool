from fastapi import APIRouter, Depends, Query
from typing import Optional
from src.api.agents.model import Agent
from src.api.agents.controller import AgentController
from src.api.auth.service import AuthService

router = APIRouter()

@router.get("/")
@router.get("")
async def get_agents(
    page: Optional[int] = Query(None),
    limit: Optional[int] = Query(None),
    user: dict = Depends(AuthService.get_current_user)
):
    return await AgentController.get_agents(page, limit)

@router.post("/")
async def create_agent(agent: Agent, user: dict = Depends(AuthService.get_current_user)):
    return await AgentController.create_agent(agent)

@router.put("/{agent_id}")
async def update_agent(agent_id: str, agent: Agent, user: dict = Depends(AuthService.get_current_user)):
    return await AgentController.update_agent(agent_id, agent)

@router.delete("/{agent_id}")
async def delete_agent_route(agent_id: str, user: dict = Depends(AuthService.get_current_user)):
    return await AgentController.delete_agent(agent_id)
