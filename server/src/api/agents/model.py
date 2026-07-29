from pydantic import BaseModel
from typing import Optional

class AgentDocumentType(BaseModel):
    document_type: str

class Agent(BaseModel):
    id: Optional[str] = None
    name: str
    model: str
    apiKey: str
    inputTokenCostPerMillion: Optional[float] = 0.0
    outputTokenCostPerMillion: Optional[float] = 0.0
