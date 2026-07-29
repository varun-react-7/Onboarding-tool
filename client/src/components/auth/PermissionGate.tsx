import React from 'react';
import { useAuthStore } from '../../stores/authStore';

interface PermissionGateProps {
  permission: string;
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

export const PermissionGate: React.FC<PermissionGateProps> = ({ 
  permission, 
  children, 
  fallback = null 
}) => {
  const permissions = useAuthStore((state) => state.permissions) || [];
  const loading = useAuthStore((state) => state.loading);
  const session = useAuthStore((state) => state.session);
  
  if (loading) return null;

  if (!session) return <>{fallback}</>;

  const hasAccess = Array.isArray(permissions) && (
    permissions.includes('admin') || 
    permissions.includes('access_control') || 
    permissions.includes('rbac.admin') ||
    permissions.includes(permission)
  );

  if (hasAccess) {
    return <>{children}</>;
  }
  
  return <>{fallback}</>;
};
