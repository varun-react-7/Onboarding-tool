from typing import TypedDict, List, Optional, Dict
from pydantic import BaseModel

class AgentState(TypedDict):
    """The state of our document generation graph."""
    project_id: str
    client_id: str
    document_type: str
    manual_notes: Optional[str]
    critic_feedback: Optional[str]
    context_chunks: List[str]
    generated_content: str
    tokens_used: int
    prompt_tokens: int
    completion_tokens: int
    agent_id: Optional[str]
    model: Optional[str]
    artifact_id: Optional[str]
    storage_path: Optional[str]
    force_scratch: bool
    hierarchical_map: Optional[dict]
    retrieval_reasoning: Optional[str]
    trace_id: Optional[str]
    is_surgical_edit: bool
    target_paths: List[str]
    call_categories: List[str]
    user_id: Optional[str]
    retry_count: int
    errors: List[str]
    # Validation-aware regeneration (new)
    is_validation_regeneration: Optional[bool]   # True when regen triggered by low validation score
    validation_context: Optional[Dict]            # Latest validation_result.report for this artifact_type
    validation_issue_paths: Optional[List[str]]   # section_path values from HIGH/MEDIUM issues
