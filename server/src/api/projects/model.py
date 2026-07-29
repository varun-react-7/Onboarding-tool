from pydantic import BaseModel
from typing import Optional
from datetime import date


class ProjectCreate(BaseModel):
    client_id:        str
    name:             str
    pricing_model_id: Optional[str]  = None
    description:      Optional[str]  = None
    start_date:       Optional[date] = None   # Optional at creation; required for contract generation
    end_date:         Optional[date] = None


class ProjectUpdate(BaseModel):
    name:             Optional[str]  = None
    description:      Optional[str]  = None
    status:           Optional[str]  = None
    pricing_model_id: Optional[str]  = None
    start_date:       Optional[date] = None
    end_date:         Optional[date] = None
