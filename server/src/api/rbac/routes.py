from fastapi import APIRouter, Depends
from src.api.rbac.model import RoleCreate, RoleUpdate, UserRoleAssignment, RolePermissionsAssignment
from src.api.rbac.controller import RBACController
from src.api.auth.service import AuthService

router = APIRouter()

@router.get("/permissions")
async def get_permissions(user: dict = Depends(AuthService.get_current_user)):
    return await RBACController.get_permissions(user)

@router.get("/roles")
async def get_roles(user: dict = Depends(AuthService.get_current_user)):
    return await RBACController.get_roles(user)

@router.post("/roles")
async def create_role(role: RoleCreate, user: dict = Depends(AuthService.get_current_user)):
    return await RBACController.create_role(role, user)

@router.put("/roles/{role_id}")
async def update_role(role_id: str, role: RoleUpdate, user: dict = Depends(AuthService.get_current_user)):
    return await RBACController.update_role(role_id, role, user)

@router.delete("/roles/{role_id}")
async def delete_role_endpoint(role_id: str, user: dict = Depends(AuthService.get_current_user)):
    return await RBACController.delete_role(role_id, user)

@router.get("/me/roles")
async def get_my_roles(user: dict = Depends(AuthService.get_current_user)):
    return await RBACController.get_my_roles(user)

@router.get("/user-roles")
async def get_user_roles(user: dict = Depends(AuthService.get_current_user)):
    return await RBACController.get_user_roles(user)

@router.post("/user-roles")
async def assign_user_role(assignment: UserRoleAssignment, user: dict = Depends(AuthService.get_current_user)):
    return await RBACController.assign_user_role(assignment, user)

@router.get("/role-permissions/{role_id}")
async def get_role_permissions(role_id: str, user: dict = Depends(AuthService.get_current_user)):
    return await RBACController.get_role_permissions(role_id, user)

@router.post("/role-permissions/{role_id}")
async def assign_role_permissions(role_id: str, assignment: RolePermissionsAssignment, user: dict = Depends(AuthService.get_current_user)):
    return await RBACController.assign_role_permissions(role_id, assignment, user)

@router.get("/me/permissions")
async def get_my_permissions(user: dict = Depends(AuthService.get_current_user)):
    return await RBACController.get_my_permissions(user)
