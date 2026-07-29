from typing import List, Optional, Dict, Any
from src.database.db import get_pool, query_one, insert_record, get_record_by_id, delete_record
from fastapi import HTTPException

class RBACService:
    @staticmethod
    async def is_admin(user_id: str) -> bool:
        pool = await get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow("""
                SELECT 1 FROM user_roles ur 
                JOIN roles r ON ur.role_id = r.id 
                WHERE ur.user_id = $1 AND r.name = 'Admin'
            """, user_id)
            return row is not None

    @staticmethod
    async def get_permissions_tree() -> List[Dict[str, Any]]:
        pool = await get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch("SELECT * FROM permissions ORDER BY name ASC")
            permissions = [dict(row) for row in rows]
            
            # Build tree
            perm_dict = {str(p["id"]): {**p, "children": []} for p in permissions}
            tree = []
            for p_id, p in perm_dict.items():
                parent_id = str(p["parent_id"]) if p["parent_id"] else None
                if parent_id and parent_id in perm_dict:
                    perm_dict[parent_id]["children"].append(p)
                else:
                    tree.append(p)
            return tree

    @staticmethod
    async def get_roles() -> List[Dict[str, Any]]:
        pool = await get_pool()
        query = """
            SELECT r.*, COUNT(rp.permission_id) as permission_count 
            FROM roles r
            LEFT JOIN role_permissions rp ON r.id = rp.role_id
            GROUP BY r.id
        """
        async with pool.acquire() as conn:
            rows = await conn.fetch(query)
            return [dict(row) for row in rows]

    @staticmethod
    async def create_role(role_data: Dict[str, Any]) -> Dict[str, Any]:
        return await insert_record("roles", role_data)

    @staticmethod
    async def update_role(role_id: str, role_data: Dict[str, Any]) -> Dict[str, Any]:
        pool = await get_pool()
        query = "UPDATE roles SET name = $1, description = $2 WHERE id = $3 RETURNING *"
        async with pool.acquire() as conn:
            row = await conn.fetchrow(query, role_data["name"], role_data["description"], role_id)
            if not row:
                raise HTTPException(status_code=404, detail="Role not found")
            return dict(row)

    @staticmethod
    async def delete_role(role_id: str):
        role = await get_record_by_id("roles", role_id)
        if role and role["name"] == "Admin":
            raise HTTPException(status_code=400, detail="Cannot delete Admin role")
        
        await delete_record("roles", role_id)
        return {"status": "success"}

    @staticmethod
    async def get_user_roles(user_id: str) -> List[Dict[str, Any]]:
        pool = await get_pool()
        query = """
            SELECT u.id as user_id, u.email, r.id as role_id, r.name as role_name
            FROM users u
            JOIN user_roles ur ON u.id = ur.user_id
            JOIN roles r ON ur.role_id = r.id
            WHERE u.id = $1
        """
        async with pool.acquire() as conn:
            rows = await conn.fetch(query, user_id)
            return [dict(row) for row in rows]

    @staticmethod
    async def get_all_user_roles() -> List[Dict[str, Any]]:
        pool = await get_pool()
        query = """
            SELECT u.id as user_id, u.email, r.id as role_id, r.name as role_name
            FROM users u
            LEFT JOIN user_roles ur ON u.id = ur.user_id
            LEFT JOIN roles r ON ur.role_id = r.id
        """
        async with pool.acquire() as conn:
            rows = await conn.fetch(query)
            return [dict(row) for row in rows]

    @staticmethod
    async def assign_user_role(user_id: str, role_id: str, current_user_id: str):
        pool = await get_pool()
        async with pool.acquire() as conn:
            # Safety: If changing current user's role, ensure they don't lose admin access if they are the only admin
            if user_id == current_user_id:
                role_to_assign = await conn.fetchrow("SELECT name FROM roles WHERE id = $1", role_id)
                if role_to_assign["name"] != "Admin":
                    admin_count = await conn.fetchval("""
                        SELECT COUNT(*) FROM user_roles ur 
                        JOIN roles r ON ur.role_id = r.id 
                        WHERE r.name = 'Admin'
                    """)
                    is_admin = await conn.fetchval("""
                        SELECT 1 FROM user_roles ur 
                        JOIN roles r ON ur.role_id = r.id 
                        WHERE ur.user_id = $1 AND r.name = 'Admin'
                    """, current_user_id)
                    if is_admin and admin_count <= 1:
                        raise HTTPException(status_code=400, detail="Cannot remove the last Admin user")

            # Clear previous and assign new (one role per user constraint for now)
            async with conn.transaction():
                await conn.execute("DELETE FROM user_roles WHERE user_id = $1", user_id)
                await conn.execute("INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)", 
                                  user_id, role_id)
        return {"status": "success"}

    @staticmethod
    async def get_role_permissions(role_id: str) -> List[str]:
        pool = await get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch("SELECT permission_id FROM role_permissions WHERE role_id = $1", role_id)
            return [str(row["permission_id"]) for row in rows]

    @staticmethod
    async def assign_role_permissions(role_id: str, permission_ids: List[str]):
        pool = await get_pool()
        async with pool.acquire() as conn:
            async with conn.transaction():
                await conn.execute("DELETE FROM role_permissions WHERE role_id = $1", role_id)
                for p_id in permission_ids:
                    await conn.execute("INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2)", 
                                      role_id, p_id)
        return {"status": "success"}

    @staticmethod
    async def get_user_permissions(user_id: str) -> List[str]:
        pool = await get_pool()
        query = """
            WITH RECURSIVE perm_tree AS (
                -- Base case: permissions directly assigned to user's roles
                SELECT p.id, p.name, p.slug, p.parent_id
                FROM permissions p
                JOIN role_permissions rp ON p.id = rp.permission_id
                JOIN user_roles ur ON rp.role_id = ur.role_id
                WHERE ur.user_id = $1
                
                UNION
                
                -- Recursive case: child permissions
                SELECT p.id, p.name, p.slug, p.parent_id
                FROM permissions p
                JOIN perm_tree pt ON p.parent_id = pt.id
            )
            SELECT DISTINCT slug FROM perm_tree
        """
        async with pool.acquire() as conn:
            rows = await conn.fetch(query, user_id)
            return [row["slug"] for row in rows]
