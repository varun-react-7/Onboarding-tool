import React, { useState, useEffect } from 'react';
import { Users } from 'lucide-react';
import { Dropdown } from '../../../components/ui/Dropdown';
import { useModal } from '../../../components/ui/Modal';
import { accessControlApi } from '../api/api';
import type { Role, UserRole } from '../types/types';

const UserPlusIcon = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
    <circle cx="8.5" cy="7" r="4" />
    <line x1="20" y1="8" x2="20" y2="14" />
    <line x1="23" y1="11" x2="17" y2="11" />
  </svg>
);

export const UserAssignment: React.FC = () => {
  const [users, setUsers] = useState<UserRole[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newUser, setNewUser] = useState({ email: '', password: '', role_id: '' });
  const { alert } = useModal();

  const fetchData = async () => {
    try {
      const [usersData, rolesData] = await Promise.all([
        accessControlApi.getUserRoles(),
        accessControlApi.getRoles()
      ]);
      setUsers(usersData);
      setRoles(rolesData);
      if (rolesData.length > 0) setNewUser(prev => ({ ...prev, role_id: rolesData[0].id }));
    } catch (error) {
      console.error("Failed to fetch user roles", error);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleRoleChange = async (userId: string, roleId: string) => {
    try {
      await accessControlApi.assignUserRole(userId, roleId);
      fetchData();
    } catch (error: any) {
      alert({
        title: 'Error',
        message: error.message || 'Failed to assign role',
        variant: 'error'
      });
    }
  };

  const handleCreateUser = async () => {
    try {
      await accessControlApi.createUser(newUser);
      setIsModalOpen(false);
      setNewUser({ email: '', password: '', role_id: roles[0]?.id || '' });
      fetchData();
    } catch (error: any) {
      alert({
        title: 'Error',
        message: error.message || 'Failed to create user',
        variant: 'error'
      });
    }
  };

  return (
    <div>
      <div className="flex justify-end mb-6">
        <button 
          onClick={() => setIsModalOpen(true)}
          className="py-3 px-6 rounded-xl bg-sky-400 text-black font-semibold border-none cursor-pointer flex items-center gap-2 hover:bg-sky-300 transition-all duration-200"
        >
          <UserPlusIcon size={18} /> Add New User
        </button>
      </div>

      <div className="glass p-0 rounded-2xl">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="bg-white/[0.02] border-b border-white/5 rounded-t-2xl">
              <th className="py-5 px-6 text-slate-400 font-semibold text-xs uppercase tracking-wider rounded-tl-2xl">User Email</th>
              <th className="py-5 px-6 text-slate-400 font-semibold text-xs uppercase tracking-wider">Assigned Role</th>
              <th className="py-5 px-6 text-slate-400 font-semibold text-xs uppercase tracking-wider rounded-tr-2xl">Created At</th>
            </tr>
          </thead>
          <tbody>
            {users.map((user, index) => (
              <tr 
                key={user.user_id} 
                className="border-b border-white/5 transition-colors duration-200 hover:bg-white/[0.02]"
                style={{ 
                  zIndex: users.length - index, // Higher rows get higher z-index so dropdowns overlap subsequent rows
                }} 
              >
                <td className="py-5 px-6">
                  <div className="flex items-center gap-3">
                    <div className="p-1.5 rounded-lg bg-white/5 flex items-center justify-center">
                      <Users size={16} className="text-slate-400" />
                    </div>
                    <span className="text-white font-medium">{user.email}</span>
                  </div>
                </td>
                <td className="py-5 px-6">
                  <Dropdown 
                    options={roles.map(r => ({ value: r.id, label: r.name }))}
                    value={user.role_id || ''}
                    onChange={(val) => handleRoleChange(user.user_id, val)}
                  />
                </td>
                <td className="py-5 px-6 text-slate-500 text-xs">
                  {new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-md flex items-center justify-center z-[1000] animate-fade-in">
          <div className="glass w-[440px] p-10 rounded-3xl border border-sky-500/20 shadow-2xl">
            <div className="flex items-center gap-4 mb-8">
              <div className="p-2.5 rounded-xl bg-sky-500/10 text-sky-400 flex items-center justify-center">
                <UserPlusIcon size={24} />
              </div>
              <h3 className="text-2xl font-bold text-white m-0">Add New User</h3>
            </div>

            <div className="mb-6">
              <label className="block mb-2 text-slate-400 text-xs font-semibold uppercase tracking-wider">Email Address</label>
              <input 
                type="email" 
                placeholder="name@company.com"
                value={newUser.email}
                onChange={e => setNewUser({...newUser, email: e.target.value})}
                className="w-full py-3.5 px-4 rounded-xl bg-slate-900/60 border border-white/10 text-white text-[0.95rem] transition-all duration-200 focus:border-sky-400 focus:shadow-[0_0_0_4px_rgba(56,189,248,0.1)] outline-none"
              />
            </div>

            <div className="mb-6">
              <label className="block mb-2 text-slate-400 text-xs font-semibold uppercase tracking-wider">Initial Password</label>
              <input 
                type="password" 
                placeholder="••••••••"
                value={newUser.password}
                onChange={e => setNewUser({...newUser, password: e.target.value})}
                className="w-full py-3.5 px-4 rounded-xl bg-slate-900/60 border border-white/10 text-white text-[0.95rem] transition-all duration-200 focus:border-sky-400 focus:shadow-[0_0_0_4px_rgba(56,189,248,0.1)] outline-none"
              />
            </div>

            <div className="mb-8">
              <label className="block mb-2 text-slate-400 text-xs font-semibold uppercase tracking-wider">Role Assignment</label>
              <Dropdown 
                options={roles.map(r => ({ value: r.id, label: r.name }))}
                value={newUser.role_id}
                onChange={(val) => setNewUser({...newUser, role_id: val})}
              />
            </div>

            <div className="flex gap-4">
              <button 
                onClick={() => setIsModalOpen(false)} 
                className="flex-1 p-4 rounded-xl bg-white/5 text-white border border-white/10 cursor-pointer font-semibold transition-colors duration-200 hover:bg-white/10"
              >
                Cancel
              </button>
              <button 
                onClick={handleCreateUser} 
                className="flex-1 p-4 rounded-xl bg-gradient-to-r from-sky-400 to-blue-600 text-white font-bold border-none cursor-pointer shadow-[0_10px_20px_-5px_rgba(56,189,248,0.4)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_15px_25px_-5px_rgba(56,189,248,0.5)]"
              >
                Create User
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
