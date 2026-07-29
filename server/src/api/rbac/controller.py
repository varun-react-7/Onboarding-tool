from fastapi import HTTPException
from src.api.rbac.service import RBACService
from src.api.rbac.model import RoleCreate, RoleUpdate, UserRoleAssignment, RolePermissionsAssignment

class RBACController:
    @staticmethod
    async def get_permissions(user: dict):
        if not await RBACService.is_admin(str(user["id"])):
            raise HTTPException(status_code=403, detail="Admin required")
        return await RBACService.get_permissions_tree()

    @staticmethod
    async def get_roles(user: dict):
        if not await RBACService.is_admin(str(user["id"])):
            raise HTTPException(status_code=403, detail="Admin required")
        return await RBACService.get_roles()

    @staticmethod
    async def create_role(role: RoleCreate, user: dict):
        if not await RBACService.is_admin(str(user["id"])):
            raise HTTPException(status_code=403, detail="Admin required")
        return await RBACService.create_role(role.dict())

    @staticmethod
    async def update_role(role_id: str, role: RoleUpdate, user: dict):
        if not await RBACService.is_admin(str(user["id"])):
            raise HTTPException(status_code=403, detail="Admin required")
        return await RBACService.update_role(role_id, role.dict())

    @staticmethod
    async def delete_role(role_id: str, user: dict):
        if not await RBACService.is_admin(str(user["id"])):
            raise HTTPException(status_code=403, detail="Admin required")
        return await RBACService.delete_role(role_id)

    @staticmethod
    async def get_my_roles(user: dict):
        return await RBACService.get_user_roles(str(user["id"]))

    @staticmethod
    async def get_user_roles(user: dict):
        if not await RBACService.is_admin(str(user["id"])):
            raise HTTPException(status_code=403, detail="Admin required")
        return await RBACService.get_all_user_roles()

    @staticmethod
    async def assign_user_role(assignment: UserRoleAssignment, user: dict):
        if not await RBACService.is_admin(str(user["id"])):
            raise HTTPException(status_code=403, detail="Admin required")
        return await RBACService.assign_user_role(assignment.user_id, assignment.role_id, str(user["id"]))

    @staticmethod
    async def get_role_permissions(role_id: str, user: dict):
        return await RBACService.get_role_permissions(role_id)

    @staticmethod
    async def assign_role_permissions(role_id: str, assignment: RolePermissionsAssignment, user: dict):
        if not await RBACService.is_admin(str(user["id"])):
            raise HTTPException(status_code=403, detail="Admin required")
        return await RBACService.assign_role_permissions(role_id, assignment.permission_ids)

    @staticmethod
    async def get_my_permissions(user: dict):
        return await RBACService.get_user_permissions(str(user["id"]))
