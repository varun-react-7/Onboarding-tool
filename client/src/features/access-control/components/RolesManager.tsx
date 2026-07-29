import React, { useState, useEffect } from 'react';
import { Shield, Plus } from 'lucide-react';
import { useModal } from '../../../components/ui/Modal';
import { accessControlApi } from '../api/api';
import type { Role } from '../types/types';

export const RolesManager: React.FC = () => {
  const [roles, setRoles] = useState<Role[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newRole, setNewRole] = useState({ name: '', description: '' });
  const { alert, confirm } = useModal();

  const fetchRoles = async () => {
    try {
      const data = await accessControlApi.getRoles();
      setRoles(data);
    } catch (error) {
      console.error("Failed to fetch roles", error);
    }
  };

  useEffect(() => {
    fetchRoles();
  }, []);

  const handleCreateRole = async () => {
    try {
      await accessControlApi.createRole(newRole);
      setIsModalOpen(false);
      setNewRole({ name: '', description: '' });
      fetchRoles();
    } catch (error: any) {
      alert({
        title: 'Error',
        message: error.message || 'Failed to create role',
        variant: 'error'
      });
    }
  };

  const handleDeleteRole = async (id: string) => {
    confirm({
      title: 'Delete Role',
      message: 'Are you sure you want to delete this role?',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await accessControlApi.deleteRole(id);
          fetchRoles();
        } catch (error: any) {
          alert({
            title: 'Error',
            message: error.message || 'Failed to delete role',
            variant: 'error'
          });
        }
      }
    });
  };

  return (
    <div>
      <div className="flex justify-end mb-6">
        <button 
          onClick={() => setIsModalOpen(true)}
          className="px-6 py-3 rounded-xl bg-sky-400 text-black font-semibold flex items-center gap-2 hover:bg-sky-300 transition-colors shadow-md shadow-sky-400/10 cursor-pointer"
        >
          <Plus size={18} /> Create New Role
        </button>
      </div>

      <div className="glass p-0 overflow-hidden rounded-2xl">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="bg-white/2 border-b border-white/5">
              <th className="px-6 py-5 text-slate-400 font-semibold text-xs md:text-sm uppercase tracking-wider">Role Name</th>
              <th className="px-6 py-5 text-slate-400 font-semibold text-xs md:text-sm uppercase tracking-wider">Description</th>
              <th className="px-6 py-5 text-slate-400 font-semibold text-xs md:text-sm uppercase tracking-wider">Permissions</th>
              <th className="px-6 py-5 text-slate-400 font-semibold text-xs md:text-sm uppercase tracking-wider text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {roles.map(role => (
              <tr key={role.id} className="border-b border-white/5 hover:bg-white/2 transition-colors">
                <td className="px-6 py-5">
                  <div className="flex items-center gap-3">
                    <div className={`w-2 h-2 rounded-full ${role.name === 'Admin' ? 'bg-amber-400' : 'bg-sky-400'}`} />
                    <span className="text-white font-semibold">{role.name}</span>
                  </div>
                </td>
                <td className="px-6 py-5 text-slate-400 text-sm md:text-base">{role.description}</td>
                <td className="px-6 py-5">
                  <div className="flex items-center gap-2">
                    <Shield size={14} className="text-sky-400" />
                    <span className="text-sky-400 font-semibold text-sm md:text-base">{role.permission_count}</span>
                    <span className="text-slate-500 text-xs md:text-sm">assigned</span>
                  </div>
                </td>
                <td className="px-6 py-5 text-right">
                  <button 
                    onClick={() => handleDeleteRole(role.id)}
                    disabled={role.name === 'Admin'}
                    className={`px-4 py-2 rounded-lg border text-sm font-semibold transition-all duration-300 ${
                      role.name === 'Admin' 
                        ? 'border-red-950/20 bg-red-950/10 text-red-500/30 cursor-not-allowed opacity-30' 
                        : 'border-red-500/20 bg-red-500/10 text-red-500 hover:bg-red-500/20 hover:scale-[1.03] active:scale-[0.98] cursor-pointer'
                    }`}
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {isModalOpen && (
        <div className="modal-overlay fixed inset-0 bg-slate-950/85 backdrop-blur-md flex items-center justify-center z-50 animate-fade-in">
          <div className="glass w-full max-w-md p-10 rounded-2xl border border-sky-500/20 shadow-2xl">
            <div className="flex items-center gap-4 mb-8">
              <div className="p-2.5 rounded-xl bg-sky-400/10 text-sky-400">
                <Plus size={24} />
              </div>
              <h3 className="text-2xl font-bold text-white m-0">Create New Role</h3>
            </div>

            <div className="mb-6">
              <label className="block mb-2 text-slate-400 text-xs font-semibold uppercase tracking-wider">Role Name</label>
              <input 
                type="text" 
                placeholder="e.g. Senior Manager"
                value={newRole.name}
                onChange={e => setNewRole({...newRole, name: e.target.value})}
                className="w-full px-4 py-3 rounded-xl bg-slate-900/60 border border-white/10 text-white text-sm focus:border-sky-400 focus:ring-4 focus:ring-sky-400/10 outline-none transition-all duration-200"
              />
            </div>

            <div className="mb-8">
              <label className="block mb-2 text-slate-400 text-xs font-semibold uppercase tracking-wider">Description</label>
              <textarea 
                placeholder="Describe the responsibilities of this role..."
                value={newRole.description}
                onChange={e => setNewRole({...newRole, description: e.target.value})}
                className="w-full px-4 py-3 rounded-xl bg-slate-900/60 border border-white/10 text-white text-sm min-h-[120px] resize-none focus:border-sky-400 focus:ring-4 focus:ring-sky-400/10 outline-none transition-all duration-200"
              />
            </div>

            <div className="flex gap-4">
              <button 
                onClick={() => setIsModalOpen(false)} 
                className="flex-1 py-3.5 rounded-xl bg-white/5 hover:bg-white/10 text-white border border-white/10 font-semibold transition-all duration-200 cursor-pointer text-center"
              >
                Cancel
              </button>
              <button 
                onClick={handleCreateRole} 
                className="flex-1 py-3.5 rounded-xl bg-gradient-to-r from-sky-400 to-blue-600 text-white font-bold transition-all duration-200 shadow-lg shadow-sky-500/20 hover:shadow-sky-500/30 hover:-translate-y-0.5 active:translate-y-0 cursor-pointer text-center"
              >
                Create Role
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
