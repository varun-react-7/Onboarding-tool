from pydantic import BaseModel

class FeatureFlagToggle(BaseModel):
    flag_id: str
    is_enabled: bool
