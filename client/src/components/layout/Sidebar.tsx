import React from 'react';
import { useNavigate, NavLink } from 'react-router-dom';
import { useAuthStore } from '../../stores/authStore';
import { Plus, LayoutDashboard, UserPlus, FileText, Clock, BarChart3, LogOut, Shield, Briefcase, ToggleRight, Zap, Terminal, Phone, ScrollText } from 'lucide-react';
import { PermissionGate } from '../auth/PermissionGate';
import { FeatureGate } from '../common/FeatureGate';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ isOpen, onClose }) => {
  const signOut = useAuthStore(state => state.signOut);
  const navigate = useNavigate();

  const handleNavClick = (path: string) => {
    navigate(path);
    if (window.innerWidth <= 1024) {
      onClose();
    }
  };

  const navLinkClassName = ({ isActive }: { isActive: boolean }) => `
    flex items-center gap-4 py-3.5 px-6 mx-3 my-1 rounded-[1.2rem] text-[0.95rem] transition-all duration-200 ease-[cubic-bezier(0.4,0,0.2,1)] relative no-underline
    ${isActive 
      ? 'text-sky-400 bg-sky-500/10 border border-sky-500/20 font-semibold shadow-[0_4px_12px_rgba(0,0,0,0.1)]' 
      : 'text-slate-400 border border-transparent font-medium hover:bg-white/5 hover:text-slate-100'
    }
  `.trim();

  return (
    <div className={`sidebar ${isOpen ? 'active' : ''} pt-4 flex flex-col`}>
      <div className="mb-8 px-6 text-center">
        <h2 className="m-0 text-primary text-[1.1rem] font-extrabold tracking-[-0.01em] uppercase">Syntrix</h2>
      </div>

      <FeatureGate feature="new_client">
        <PermissionGate permission="clients.manage">
          <div className="px-4 mb-8">
            <button
              onClick={() => handleNavClick('/clients/new')}
              className="w-full py-[0.875rem] px-5 rounded-[1.2rem] bg-slate-800/30 border border-white/10 text-white flex items-center justify-center gap-[0.6rem] cursor-pointer text-sm font-semibold hover:bg-slate-800/50 transition-all duration-200"
            >
              <Plus size={18} /> New Client
            </button>
          </div>
        </PermissionGate>
      </FeatureGate>

      <nav className="no-scrollbar flex flex-col flex-1 overflow-y-auto pb-4">

        <FeatureGate feature="dashboard">
          <PermissionGate permission="dashboard.view">
            <NavLink to="/" className={navLinkClassName} onClick={() => window.innerWidth <= 1024 && onClose()}>
              <LayoutDashboard size={18} /> Dashboard
            </NavLink>
          </PermissionGate>
        </FeatureGate>

        <FeatureGate feature="clients">
          <PermissionGate permission="clients.view">
            <NavLink to="/clients" className={navLinkClassName} onClick={() => window.innerWidth <= 1024 && onClose()}>
              <UserPlus size={18} /> Clients
            </NavLink>
          </PermissionGate>
        </FeatureGate>

        {/* ─── Feature-flagged items ─── */}
        <FeatureGate feature="projects">
          <PermissionGate permission="projects.view">
            <NavLink to="/projects" className={navLinkClassName} onClick={() => window.innerWidth <= 1024 && onClose()}>
              <Briefcase size={18} /> Projects
            </NavLink>
          </PermissionGate>
        </FeatureGate>

        <FeatureGate feature="documents_types">
          <PermissionGate permission="documents.templates.view">
            <NavLink to="/templates" className={navLinkClassName} onClick={() => window.innerWidth <= 1024 && onClose()}>
              <FileText size={18} /> Templates
            </NavLink>
          </PermissionGate>
        </FeatureGate>

        <FeatureGate feature="documents_types">
          <PermissionGate permission="documents.templates.view">
            <NavLink to="/generation-config" className={navLinkClassName} onClick={() => window.innerWidth <= 1024 && onClose()}>
              <Zap size={18} /> Generation Config
            </NavLink>
          </PermissionGate>
        </FeatureGate>

        <FeatureGate feature="validation_config">
          <PermissionGate permission="validation.config.view">
            <NavLink to="/validation-config" className={navLinkClassName} onClick={() => window.innerWidth <= 1024 && onClose()}>
              <Shield size={18} /> Validation Config
            </NavLink>
          </PermissionGate>
        </FeatureGate>

        <FeatureGate feature="contract_configuration">
          <PermissionGate permission="contracts.config.manage">
            <NavLink to="/contract-config" className={navLinkClassName} onClick={() => window.innerWidth <= 1024 && onClose()}>
              <ScrollText size={18} /> Contract Config
            </NavLink>
          </PermissionGate>
        </FeatureGate>

        <FeatureGate feature="history">
          <PermissionGate permission="history.view">
            <NavLink to="/history" className={navLinkClassName} onClick={() => window.innerWidth <= 1024 && onClose()}>
              <Clock size={18} /> History
            </NavLink>
          </PermissionGate>
        </FeatureGate>

        <FeatureGate feature="ai_agent">
          <PermissionGate permission="settings.ai.manage">
            <NavLink to="/settings" className={navLinkClassName} onClick={() => window.innerWidth <= 1024 && onClose()}>
              <BarChart3 size={18} /> AI Agent
            </NavLink>
          </PermissionGate>
        </FeatureGate>

        {/* ─── Admin-only items ─── */}
        <PermissionGate permission="access_control">
          <NavLink to="/access-control" className={navLinkClassName} onClick={() => window.innerWidth <= 1024 && onClose()}>
            <Shield size={18} /> Access Control
          </NavLink>
        </PermissionGate>

        <PermissionGate permission="access_control">
          <NavLink to="/feature-control" className={navLinkClassName} onClick={() => window.innerWidth <= 1024 && onClose()}>
            <ToggleRight size={18} /> Feature Control
          </NavLink>
        </PermissionGate>

        <FeatureGate feature="enable_system_prompts_ui">
          <PermissionGate permission="settings.prompts.manage">
            <NavLink to="/system-prompts" className={navLinkClassName} onClick={() => window.innerWidth <= 1024 && onClose()}>
              <Terminal size={18} /> System Prompts
            </NavLink>
          </PermissionGate>
        </FeatureGate>

        <FeatureGate feature="call_types">
          <PermissionGate permission="call_types.manage">
            <NavLink to="/call-types" className={navLinkClassName} onClick={() => window.innerWidth <= 1024 && onClose()}>
              <Phone size={18} /> Call Types
            </NavLink>
          </PermissionGate>
        </FeatureGate>

        <FeatureGate feature="call_types">
          <PermissionGate permission="call_types.view">
            <NavLink to="/call-history" className={navLinkClassName} onClick={() => window.innerWidth <= 1024 && onClose()}>
              <Clock size={18} /> Call History
            </NavLink>
          </PermissionGate>
        </FeatureGate>

      </nav>

      {/* ─── Sidebar Footer ─── */}
      <div className="mt-auto p-4 pt-4 px-5 pb-5 border-t border-white/5 bg-slate-950/20 flex flex-col gap-1">
        <button
          onClick={() => {
            signOut();
            onClose();
          }}
          className="flex items-center gap-[0.875rem] py-[0.875rem] px-5 bg-transparent border-none text-slate-400 cursor-pointer text-[0.95rem] font-medium text-left rounded-[1.2rem] transition-all duration-200 w-full hover:text-red-500 hover:bg-red-500/5"
        >
          <LogOut size={18} /> 
          <span>Log Out</span>
        </button>
        
        <div className="px-5 text-[0.7rem] text-slate-600 font-medium opacity-60">
          v1.0.4-stable
        </div>
      </div>
    </div>
  );
};
