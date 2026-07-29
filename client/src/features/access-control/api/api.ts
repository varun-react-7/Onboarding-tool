import { api } from '../../../lib/api';
import type { Permission, Role, UserRole } from '../types/types';

export const accessControlApi = {
  getRoles: () =>
    api.get<Role[]>('/rbac/roles'),

  getPermissions: () =>
    api.get<Permission[]>('/rbac/permissions'),

  getRolePermissions: (roleId: string) =>
    api.get<string[]>(`/rbac/role-permissions/${roleId}`),

  saveRolePermissions: (roleId: string, permissionIds: string[]) =>
    api.post<void>(`/rbac/role-permissions/${roleId}`, { permission_ids: permissionIds }),

  createRole: (roleData: { name: string; description: string }) =>
    api.post<Role>('/rbac/roles', roleData),

  deleteRole: (id: string) =>
    api.delete<void>(`/rbac/roles/${id}`),

  getUserRoles: () =>
    api.get<UserRole[]>('/rbac/user-roles'),

  assignUserRole: (userId: string, roleId: string) =>
    api.post<void>('/rbac/user-roles', { user_id: userId, role_id: roleId }),

  createUser: (userData: any) =>
    api.post<any>('/auth/users', userData)
};
