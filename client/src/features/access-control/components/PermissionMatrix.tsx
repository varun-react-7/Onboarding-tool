import React, { useState, useEffect } from 'react';
import { ChevronDown, Check } from 'lucide-react';
import { Dropdown } from '../../../components/ui/Dropdown';
import { useModal } from '../../../components/ui/Modal';
import { accessControlApi } from '../api/api';
import type { Role, Permission } from '../types/types';

export const PermissionMatrix: React.FC = () => {
  const [roles, setRoles] = useState<Role[]>([]);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string>('');
  const [rolePermissions, setRolePermissions] = useState<string[]>([]);
  const { alert } = useModal();

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [rolesData, permsData] = await Promise.all([
          accessControlApi.getRoles(),
          accessControlApi.getPermissions()
        ]);
        setRoles(rolesData);
        setPermissions(permsData);
        if (rolesData.length > 0) setSelectedRoleId(rolesData[0].id);
      } catch (error) {
        console.error("Failed to fetch roles/permissions", error);
      }
    };
    fetchData();
  }, []);

  useEffect(() => {
    if (selectedRoleId) {
      accessControlApi.getRolePermissions(selectedRoleId)
        .then(data => setRolePermissions(data))
        .catch(err => console.error("Failed to fetch role permissions", err));
    }
  }, [selectedRoleId]);

  const togglePermission = (id: string) => {
    setRolePermissions(prev => 
      prev.includes(id) ? prev.filter(p => p !== id) : [...prev, id]
    );
  };

  const savePermissions = async () => {
    try {
      await accessControlApi.saveRolePermissions(selectedRoleId, rolePermissions);
      alert({
        title: 'Success',
        message: 'Permissions updated successfully!',
        variant: 'success'
      });
    } catch (error: any) {
      alert({
        title: 'Error',
        message: error.message || 'Failed to update permissions',
        variant: 'error'
      });
    }
  };

  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});

  const toggleRow = (id: string) => {
    setExpandedRows(prev => ({
      ...prev,
      [id]: prev[id] === false ? true : false
    }));
  };

  const renderPermissionRow = (perm: Permission, depth = 0) => {
    const isExpanded = expandedRows[perm.id] !== false;
    const hasChildren = perm.children && perm.children.length > 0;

    return (
      <React.Fragment key={perm.id}>
        <tr className="border-b border-white/5 hover:bg-white/2 transition-colors">
          <td 
            className="px-6 py-4 flex items-center gap-2"
            style={{ paddingLeft: `${1.5 + depth * 2}rem` }}
          >
            {hasChildren ? (
              <ChevronDown 
                size={14} 
                className={`text-slate-500 cursor-pointer transition-transform duration-200 ${isExpanded ? 'rotate-0' : '-rotate-90'}`}
                onClick={() => toggleRow(perm.id)}
              />
            ) : (
              <div className="w-3.5" />
            )}
            <span 
              onClick={() => hasChildren && toggleRow(perm.id)}
              className={`${depth === 0 ? 'text-white font-semibold' : 'text-slate-400 font-normal'} ${hasChildren ? 'cursor-pointer' : 'cursor-default'}`}
            >
              {perm.name}
            </span>
          </td>
          <td className="px-6 py-4 text-slate-500 text-xs md:text-sm">{perm.slug}</td>
          <td className="px-6 py-4 text-center">
            <div 
              onClick={() => togglePermission(perm.id)}
              className={`w-5 h-5 rounded border-2 mx-auto cursor-pointer flex items-center justify-center transition-all ${
                rolePermissions.includes(perm.id) 
                  ? 'border-sky-400 bg-sky-400' 
                  : 'border-slate-700 bg-transparent hover:border-slate-600'
              }`}
            >
              {rolePermissions.includes(perm.id) && <Check size={14} className="text-black" strokeWidth={3} />}
            </div>
          </td>
        </tr>
        {hasChildren && isExpanded && perm.children!.map((child: Permission) => renderPermissionRow(child, depth + 1))}
      </React.Fragment>
    );
  };

  return (
    <div>
      <div className="flex justify-between items-center mb-6">
        <div className="flex items-center gap-4">
          <span className="text-slate-400">Select Role:</span>
          <Dropdown 
            options={roles.map(r => ({ value: r.id, label: r.name }))}
            value={selectedRoleId}
            onChange={setSelectedRoleId}
          />
        </div>
        <button 
          onClick={savePermissions}
          className="px-6 py-3 rounded-xl bg-sky-400 text-black font-semibold hover:bg-sky-300 transition-colors shadow-md shadow-sky-400/10 cursor-pointer"
        >
          Save Changes
        </button>
      </div>

      <div className="glass p-0 overflow-hidden rounded-2xl">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="bg-white/2 border-b border-white/5">
              <th className="px-6 py-5 text-slate-400 font-semibold text-xs md:text-sm uppercase tracking-wider">Permission Name</th>
              <th className="px-6 py-5 text-slate-400 font-semibold text-xs md:text-sm uppercase tracking-wider">Slug</th>
              <th className="px-6 py-5 text-slate-400 font-semibold text-xs md:text-sm uppercase tracking-wider text-center">Status</th>
            </tr>
          </thead>
          <tbody>
            {permissions.map(perm => renderPermissionRow(perm))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
