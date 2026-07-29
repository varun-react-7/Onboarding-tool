from pydantic import BaseModel
from typing import Optional

class DocumentTemplate(BaseModel):
    id: Optional[str] = None
    name: str
    description: Optional[str] = ""
    prompt: str
    agent_id: Optional[str] = None
