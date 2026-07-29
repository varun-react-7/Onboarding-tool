from pydantic import BaseModel
from typing import Optional


class ValidationConfigRequest(BaseModel):
    name: str
    prompt: Optional[str] = ""          # Optional — empty means use system prompt only
    agent_id: Optional[str] = None      # Kept for backward compat but unused by pipeline
    is_active: Optional[bool] = False


class ValidationConfigUpdateRequest(BaseModel):
    name: Optional[str] = None
    prompt: Optional[str] = None
    agent_id: Optional[str] = None
    is_active: Optional[bool] = None
