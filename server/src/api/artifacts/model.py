from pydantic import BaseModel
from typing import Optional

class GenerateRequest(BaseModel):
    document_type: str
    client_id: Optional[str] = None
    project_id: Optional[str] = None
    manual_notes: Optional[str] = None
    force_scratch: Optional[bool] = False
    # Validation-aware regeneration: when True, retrieve_context_node will
    # load the latest validation_result.report for this artifact_type and
    # inject it as a correction directive into the generation context.
    is_validation_regeneration: Optional[bool] = False
