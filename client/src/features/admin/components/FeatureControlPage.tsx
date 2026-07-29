import { useState, useEffect } from 'react';
import type { FC } from 'react';
import { useFeatureStore } from '../../../stores/featureStore';
import { useAuthStore } from '../../../stores/authStore';
import { 
  ToggleLeft, ToggleRight, Save, Globe, Bot, Eye, ShieldCheck, PhoneCall, 
  History, FileSignature, FolderGit, Users, Key, Terminal, Sliders, Info, 
  Search, CheckCircle2, AlertTriangle, ShieldAlert
} from 'lucide-react';

const getFlagIcon = (key: string) => {
  const k = key.toLowerCase();
  if (k.includes('agent')) return <Bot className="text-sky-400" size={20} />;
  if (k.includes('observability')) return <Eye className="text-emerald-400" size={20} />;
  if (k.includes('validation')) return <ShieldCheck className="text-violet-400" size={20} />;
  if (k.includes('call_type') || k.includes('call-type') || k.includes('call')) return <PhoneCall className="text-pink-400" size={20} />;
  if (k.includes('history')) return <History className="text-amber-400" size={20} />;
  if (k.includes('contract')) return <FileSignature className="text-blue-400" size={20} />;
  if (k.includes('project')) return <FolderGit className="text-teal-400" size={20} />;
  if (k.includes('client')) return <Users className="text-indigo-400" size={20} />;
  if (k.includes('rbac') || k.includes('role') || k.includes('access')) return <Key className="text-orange-400" size={20} />;
  if (k.includes('prompt')) return <Terminal className="text-fuchsia-400" size={20} />;
  return <Sliders className="text-slate-400" size={20} />;
};

export const FeatureControlPage: FC = () => {
  const { flags, fetchFlags, saveToggle, loading } = useFeatureStore();
  const session = useAuthStore((state) => state.session);
  
  const [draft, setDraft] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  // Load Flags on mount
  useEffect(() => {
    if (session) {
      fetchFlags(session.access_token);
    }
  }, [session, fetchFlags]);

  // Sync draft when flags load
  useEffect(() => {
    if (!loading && flags.length > 0) {
      const initial: Record<string, boolean> = {};
      flags.forEach((f) => { initial[f.id] = f.is_enabled; });
      setDraft(initial);
    }
  }, [flags, loading]);

  const changedIds = flags.filter((f) => draft[f.id] !== undefined && draft[f.id] !== f.is_enabled).map((f) => f.id);
  const hasChanges = changedIds.length > 0;

  const handleSave = async () => {
    if (!session || !hasChanges) return;
    setSaving(true); setError(null); setSuccess(false);
    try {
      for (const id of changedIds) {
        await saveToggle(id, draft[id], session.access_token);
      }
      setSuccess(true);
      await fetchFlags(session.access_token);
      setTimeout(() => setSuccess(false), 4000);
    } catch (err: any) {
      setError(err.message);
    } finally { setSaving(false); }
  };

  const filteredFlags = flags.filter(flag => 
    flag.label.toLowerCase().includes(searchTerm.toLowerCase()) ||
    flag.key.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (flag.description || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  const totalEnabled = flags.filter(f => draft[f.id] ?? f.is_enabled).length;
  const totalDisabled = flags.length - totalEnabled;

  return (
    <div className="page-container animate-fade-in p-8">
      {/* Page Header */}
      <div className="mb-10">
        <div className="flex items-center gap-4 mb-3">
          <div className="p-2 rounded-xl bg-sky-500/10 text-sky-400 flex items-center justify-center">
            <Globe size={24} />
          </div>
          <h1 className="text-4xl font-extrabold text-white m-0 tracking-tight">Global Feature Flags</h1>
        </div>
        <p className="text-slate-400 text-lg max-w-[700px] leading-relaxed">
          Toggle client onboarding modules, validation engines, and legal generators ON or OFF globally. These configurations apply instantly across the environment.
        </p>
      </div>

      {success && (
        <div className="flex items-center gap-3 py-3 px-5 mb-8 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-sm animate-fade-in shadow-[0_0_15px_rgba(16,185,129,0.05)]">
          <CheckCircle2 size={18} className="shrink-0" />
          <span>✓ Configurations compiled and updated successfully for all active user sessions!</span>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-3 py-3 px-5 mb-8 rounded-2xl bg-red-500/10 border border-red-500/30 text-red-300 text-sm animate-fade-in">
          <ShieldAlert size={18} className="shrink-0" />
          <span>Error: {error}</span>
        </div>
      )}

      {/* Two Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        
        {/* LEFT COLUMN: Sidebar Stats & Save Controls */}
        <div className="glass p-6 rounded-3xl border border-white/[0.05] flex flex-col gap-6 lg:sticky lg:top-8">
          <div className="text-xs font-bold text-slate-300 uppercase tracking-widest border-b border-white/[0.04] pb-3.5 flex items-center gap-2">
            <Sliders size={15} className="text-sky-400" /> Controls & Analytics
          </div>

          {/* Search box */}
          <div className="flex items-center gap-3 bg-[rgba(15,23,42,0.6)] py-2.5 px-4 rounded-xl border border-white/[0.06]">
            <Search size={16} className="text-slate-500" />
            <input 
              type="text" 
              placeholder="Search features..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-transparent border-none text-white text-sm outline-none placeholder:text-slate-605"
            />
          </div>

          {/* Stats grid */}
          <div className="grid grid-cols-2 gap-3.5 mt-1">
            <div className="bg-white/[0.02] border border-white/[0.04] p-4 rounded-2xl text-center">
              <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1.5">Enabled</span>
              <strong className="text-xl text-sky-400 font-extrabold">{totalEnabled}</strong>
            </div>
            <div className="bg-white/[0.02] border border-white/[0.04] p-4 rounded-2xl text-center">
              <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1.5">Disabled</span>
              <strong className="text-xl text-slate-500 font-extrabold">{totalDisabled}</strong>
            </div>
          </div>

          {/* Guidelines info card */}
          <div className="flex items-start gap-3 p-4 bg-sky-500/[0.02] border border-sky-500/10 rounded-2xl text-slate-400 leading-relaxed text-xs">
            <Info size={16} className="text-sky-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold text-slate-300 block mb-0.5">Application Propagation:</span>
              Toggling modules off blocks routing, navigations, and actions instantaneously. Enable them again to restore standard operational capacities.
            </div>
          </div>

          {/* Save changes button */}
          <div className="mt-2 flex flex-col gap-3">
            {hasChanges && (
              <div className="text-center text-xs text-yellow-500 font-semibold flex items-center justify-center gap-1.5 animate-pulse bg-yellow-500/5 py-2 rounded-xl border border-yellow-500/10">
                <AlertTriangle size={13} /> {changedIds.length} draft change{changedIds.length !== 1 ? 's' : ''} pending compile
              </div>
            )}
            <button 
              onClick={handleSave} 
              disabled={!hasChanges || saving} 
              className={`w-full py-4 px-6 rounded-2xl border-none font-bold flex items-center justify-center gap-2 transition-all duration-300 ${
                hasChanges 
                  ? 'bg-sky-400 hover:bg-sky-300 text-slate-950 shadow-lg shadow-sky-500/20 hover:-translate-y-0.5 active:translate-y-0 active:scale-98 cursor-pointer' 
                  : 'bg-slate-800/50 text-slate-650 cursor-not-allowed'
              }`}
            >
              <Save size={18} /> {saving ? 'Saving...' : 'Update Global Settings'}
            </button>
          </div>
        </div>

        {/* RIGHT COLUMN: Interactive Grid of Feature Flags */}
        <div className="lg:col-span-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {filteredFlags.map((flag) => {
              const currentValue = draft[flag.id] ?? flag.is_enabled;
              const isChanged = currentValue !== flag.is_enabled;
              
              return (
                <div 
                  key={flag.id} 
                  className={`glass p-5 rounded-2xl border flex flex-col gap-4 transition-all duration-300 select-none hover-glow hover:scale-[1.01] ${
                    isChanged 
                      ? 'border-yellow-500/30 bg-[rgba(234,179,8,0.03)] shadow-[0_0_15px_rgba(234,179,8,0.02)]' 
                      : currentValue 
                        ? 'border-sky-500/15 bg-slate-900/40 shadow-[0_0_15px_rgba(56,189,248,0.01)]' 
                        : 'border-white/[0.04] bg-slate-900/10 opacity-70 hover:opacity-90'
                  }`}
                >
                  <div className="flex justify-between items-start">
                    <div className={`p-3 rounded-xl flex items-center justify-center ${currentValue ? 'bg-white/5 border border-white/5' : 'bg-transparent border border-white/[0.02]'}`}>
                      {getFlagIcon(flag.key)}
                    </div>
                    
                    <button 
                      onClick={() => setDraft(p => ({...p, [flag.id]: !p[flag.id]}))} 
                      disabled={saving} 
                      className={`bg-transparent border-none cursor-pointer transition-colors duration-300 outline-none p-0 flex items-center justify-center ${
                        currentValue ? 'text-sky-400' : 'text-slate-700'
                      }`}
                      title={currentValue ? "Disable Module" : "Enable Module"}
                    >
                      {currentValue ? <ToggleRight size={44} /> : <ToggleLeft size={44} />}
                    </button>
                  </div>

                  <div className="min-h-[75px] flex flex-col justify-end">
                    <div className="flex items-center gap-2">
                      <span className={`text-base font-bold tracking-tight ${currentValue ? 'text-slate-100' : 'text-slate-500'}`}>{flag.label}</span>
                      {isChanged && (
                        <span className="text-[9px] font-black uppercase bg-yellow-500/10 border border-yellow-500/25 px-1.5 py-0.5 rounded text-yellow-500 tracking-wider animate-pulse">Draft</span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-2 mb-0 leading-relaxed min-h-[32px] line-clamp-2">{flag.description || 'No descriptive insights.'}</p>
                  </div>
                </div>
              );
            })}
            
            {filteredFlags.length === 0 && (
              <div className="glass p-12 text-center rounded-3xl border border-white/[0.05] col-span-2">
                <Sliders size={40} className="text-slate-700 mx-auto mb-4" />
                <h3 className="text-slate-300 font-bold mb-1">No Flags Match Search</h3>
                <p className="text-slate-500 text-xs m-0">Try typing a different keyword or filter criteria.</p>
              </div>
            )}
          </div>
        </div>

      </div>
    </div>
  );
};
