from pydantic import BaseModel
from typing import List, Optional

class RoleCreate(BaseModel):
    name: str
    description: Optional[str] = None

class RoleUpdate(BaseModel):
    name: str
    description: Optional[str] = None

class UserRoleAssignment(BaseModel):
    user_id: str
    role_id: str

class RolePermissionsAssignment(BaseModel):
    permission_ids: List[str]
