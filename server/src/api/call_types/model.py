from pydantic import BaseModel
from typing import Optional, List


class CallTypeParameterCreate(BaseModel):
    parameter_key: str
    label: str
    description: Optional[str] = None
    prompt_fragment: str
    parameter_type: Optional[str] = "evaluation"
    is_required: Optional[bool] = True
    display_order: Optional[int] = 0


class CallTypeParameterUpdate(BaseModel):
    label: Optional[str] = None
    description: Optional[str] = None
    prompt_fragment: Optional[str] = None
    parameter_type: Optional[str] = None
    is_required: Optional[bool] = None
    display_order: Optional[int] = None


class CallTypeCreate(BaseModel):
    name: str
    description: Optional[str] = None
    color: Optional[str] = "#38bdf8"
    icon: Optional[str] = "phone"
    is_active: Optional[bool] = True
    display_order: Optional[int] = 0


class CallTypeUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    color: Optional[str] = None
    icon: Optional[str] = None
    is_active: Optional[bool] = None
    display_order: Optional[int] = None
