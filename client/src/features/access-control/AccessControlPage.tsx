import React, { useState } from 'react';
import { Shield, Lock, Users } from 'lucide-react';
import { RolesManager } from './components/RolesManager';
import { PermissionMatrix } from './components/PermissionMatrix';
import { UserAssignment } from './components/UserAssignment';
import { PermissionGate } from '../../components/auth/PermissionGate';

const TabButton: React.FC<{ active: boolean, onClick: () => void, icon: React.ReactNode, label: string }> = ({ active, onClick, icon, label }) => (
  <button 
    onClick={onClick}
    className={`flex items-center gap-3 py-3 px-6 rounded-xl cursor-pointer text-[0.95rem] font-semibold transition-all duration-200 ${
      active 
        ? 'bg-sky-500/10 text-sky-400 border border-sky-400' 
        : 'bg-transparent text-slate-400 border border-transparent'
    }`}
  >
    {icon} {label}
  </button>
);

export const AccessControlPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'roles' | 'permissions' | 'users'>('roles');
  
  return (
    <div className="page-container animate-fade-in p-8">
      <div className="mb-12">
        <div className="flex items-center gap-4 mb-3">
          <div className="p-2 rounded-xl bg-sky-500/10 text-sky-400 flex items-center justify-center">
            <Shield size={24} />
          </div>
          <h1 className="text-4xl font-extrabold text-white m-0 tracking-tight">Access Control</h1>
        </div>
        <p className="text-slate-400 text-lg max-w-[600px] leading-relaxed">
          Configure and manage granular access rights, system roles, and employee permission mapping across the organization.
        </p>
      </div>

      <div className="glass inline-flex gap-2 mb-10 p-2 rounded-2xl border border-white/5">
        <PermissionGate permission="rbac.roles.view">
          <TabButton 
            active={activeTab === 'roles'} 
            onClick={() => setActiveTab('roles')}
            icon={<Shield size={18} />}
            label="Roles Management"
          />
        </PermissionGate>
        <PermissionGate permission="rbac.permissions.view">
          <TabButton 
            active={activeTab === 'permissions'} 
            onClick={() => setActiveTab('permissions')}
            icon={<Lock size={18} />}
            label="Permission Matrix"
          />
        </PermissionGate>
        <PermissionGate permission="rbac.users.view">
          <TabButton 
            active={activeTab === 'users'} 
            onClick={() => setActiveTab('users')}
            icon={<Users size={18} />}
            label="User Assignment"
          />
        </PermissionGate>
      </div>

      <div className="tab-content animate-[fadeIn_0.4s_ease-out]">
        {activeTab === 'roles' && (
          <PermissionGate permission="rbac.roles.view" fallback={<div className="glass card p-10 text-center text-muted">You do not have permission to manage roles.</div>}>
            <RolesManager />
          </PermissionGate>
        )}
        {activeTab === 'permissions' && (
          <PermissionGate permission="rbac.permissions.view" fallback={<div className="glass card p-10 text-center text-muted">You do not have permission to manage permissions.</div>}>
            <PermissionMatrix />
          </PermissionGate>
        )}
        {activeTab === 'users' && (
          <PermissionGate permission="rbac.users.view" fallback={<div className="glass card p-10 text-center text-muted">You do not have permission to manage user assignments.</div>}>
            <UserAssignment />
          </PermissionGate>
        )}
      </div>
    </div>
  );
};
