from pydantic import BaseModel
from typing import Optional, List


class ImpactAnalysisRequest(BaseModel):
    project_id: str
    client_id: str
    document_id: Optional[str] = None
    trigger_type: str = "transcript"  # 'transcript' | 'requirement_document' | 'manual_notes'
    content: Optional[str] = None     # Raw content override (if not using transcript analysis output)
    selected_document_types: Optional[List[str]] = None



class ImpactDecisionRequest(BaseModel):
    decision: str  # 'confirmed' | 'rejected'
