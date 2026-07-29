import { useState, useEffect } from 'react';
import {
  Save,
  Bot,
  Key,
  Loader2,
  Plus,
  Trash2,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Sparkles
} from 'lucide-react';
import { useModal } from '../../../components/ui/Modal';
import { authApi } from '../api/api';
import type { Agent } from '../types/types';

export const SettingsView = () => {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null);

  // Pagination states
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  // Status track states
  const [dirtyIds, setDirtyIds] = useState<Set<string>>(new Set());
  const [savingIds, setSavingIds] = useState<Set<string>>(new Set());
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());

  const { alert, confirm } = useModal();

  const fetchAgents = async (pageNumber: number, overrideAgents?: Agent[]) => {
    try {
      const paginatedData = await authApi.getAgents(pageNumber, 4);

      const agentsToFilter = overrideAgents || agents;
      const unsaved = agentsToFilter.filter(a => a.id.startsWith('new-'));
      
      let serverItems: Agent[] = [];
      let totalP = 1;
      let curPage = 1;

      if (Array.isArray(paginatedData)) {
        // Fallback: If server returned a raw array, perform client-side slicing/pagination
        const allItems = paginatedData;
        const total = allItems.length;
        totalP = Math.max(1, Math.ceil(total / 4));
        curPage = Math.min(pageNumber, totalP);
        
        const start = (curPage - 1) * 4;
        serverItems = allItems.slice(start, start + 4);
      } else if (paginatedData && Array.isArray(paginatedData.items)) {
        // Primary: Server returned paginated object structure
        serverItems = paginatedData.items;
        totalP = paginatedData.pages || 1;
        curPage = paginatedData.page || 1;
      }

      const mergedAgents = [...unsaved, ...serverItems];
      setAgents(mergedAgents);
      setTotalPages(totalP);
      setPage(curPage);

      // Auto select the first item if none is active or active is missing
      if (mergedAgents.length > 0) {
        setActiveAgentId(prev => {
          if (prev && mergedAgents.some(a => a.id === prev)) {
            return prev;
          }
          return mergedAgents[0].id;
        });
      } else {
        setActiveAgentId(null);
      }
    } catch (error) {
      console.error("Failed to fetch agents", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAgents(1);
  }, []);

  const markDirty = (id: string) => {
    setDirtyIds(prev => new Set(prev).add(id));
  };

  const handleAddAgent = () => {
    const tempId = `new-${Date.now()}`;
    const newAgent: Agent = {
      id: tempId,
      name: 'New AI Agent',
      model: '',
      apiKey: '',
      inputTokenCostPerMillion: 0,
      outputTokenCostPerMillion: 0
    };

    setAgents(prev => [newAgent, ...prev]);
    setActiveAgentId(tempId);
    setDirtyIds(prev => new Set(prev).add(tempId));
  };

  const activeAgentIndex = agents.findIndex(a => a.id === activeAgentId);
  const activeAgent = activeAgentIndex !== -1 ? agents[activeAgentIndex] : null;

  const updateAgentField = (field: keyof Agent, value: string | number) => {
    if (!activeAgentId || activeAgentIndex === -1) return;
    const next = [...agents];
    (next[activeAgentIndex] as any)[field] = value;
    setAgents(next);
    markDirty(activeAgentId);
    setSavedIds(prev => {
      const nextSaved = new Set(prev);
      nextSaved.delete(activeAgentId);
      return nextSaved;
    });
  };

  const handleDeleteActiveAgent = () => {
    if (!activeAgentId || !activeAgent) return;

    confirm({
      title: 'Delete Agent',
      message: `Are you sure you want to delete "${activeAgent.name}"? This cannot be undone.`,
      variant: 'danger',
      onConfirm: async () => {
        if (!activeAgent.id.startsWith('new-')) {
          try {
            await authApi.deleteAgent(activeAgent.id);
          } catch (err) {
            alert({ title: 'Error', message: 'Failed to delete agent.', variant: 'error' });
            return;
          }
        }
        
        const nextAgents = agents.filter(a => a.id !== activeAgentId);
        setAgents(nextAgents);

        setDirtyIds(prev => { const s = new Set(prev); s.delete(activeAgentId); return s; });
        setSavingIds(prev => { const s = new Set(prev); s.delete(activeAgentId); return s; });
        setSavedIds(prev => { const s = new Set(prev); s.delete(activeAgentId); return s; });

        alert({
          title: 'Success',
          message: 'AI Agent deleted successfully.',
          variant: 'success'
        });

        setLoading(true);
        await fetchAgents(page, nextAgents);
      }
    });
  };

  const isModelFormatInvalid = (model: string) =>
    model.trim().length > 0 && !model.trim().includes('/');

  const handleSaveActiveAgent = async () => {
    if (!activeAgentId || !activeAgent) return;

    if (isModelFormatInvalid(activeAgent.model)) {
      alert({
        title: 'Invalid Model Name',
        message: `"${activeAgent.name}" has an invalid model format. Use "provider/model-name", e.g. "openai/gpt-4o".`,
        variant: 'error'
      });
      return;
    }

    if (!activeAgent.name.trim()) {
      alert({ title: 'Missing Name', message: 'Agent name cannot be empty.', variant: 'error' });
      return;
    }

    const isNew = activeAgent.id.startsWith('new-');

    if (isNew && !activeAgent.apiKey?.trim()) {
      alert({ title: 'Missing API Key', message: 'Please enter an API key for this agent.', variant: 'error' });
      return;
    }

    setSavingIds(prev => new Set(prev).add(activeAgentId));
    try {
      if (isNew) {
        const { id, ...agentData } = activeAgent;
        const data = await authApi.createAgent(agentData);
        
        setDirtyIds(prev => { const s = new Set(prev); s.delete(activeAgentId); return s; });
        setSavedIds(prev => new Set(prev).add(data.id));
        setTimeout(() => setSavedIds(prev => { const s = new Set(prev); s.delete(data.id); return s; }), 2500);
        
        alert({
          title: 'Success',
          message: 'AI Agent created successfully.',
          variant: 'success'
        });

        setLoading(true);
        const nextAgents = agents.filter(a => a.id !== activeAgentId);
        setAgents(nextAgents);
        await fetchAgents(1, nextAgents);
        setActiveAgentId(data.id);
      } else {
        await authApi.updateAgent(activeAgent.id, activeAgent);
        
        setDirtyIds(prev => { const s = new Set(prev); s.delete(activeAgentId); return s; });
        setSavedIds(prev => new Set(prev).add(activeAgentId));
        setTimeout(() => setSavedIds(prev => { const s = new Set(prev); s.delete(activeAgentId); return s; }), 2500);

        alert({
          title: 'Success',
          message: 'AI Agent updated successfully.',
          variant: 'success'
        });

        setLoading(true);
        await fetchAgents(page);
      }
    } catch (err) {
      console.error(err);
      alert({ title: 'Save Failed', message: 'Could not save agent. Check console for details.', variant: 'error' });
    } finally {
      setSavingIds(prev => { const s = new Set(prev); s.delete(activeAgentId); return s; });
    }
  };

  const handlePageChange = async (newPage: number) => {
    if (newPage < 1 || newPage > totalPages) return;
    setLoading(true);
    await fetchAgents(newPage);
  };

  if (loading && agents.length === 0) {
    return (
      <div className="flex justify-center items-center min-h-[60vh]">
        <Loader2 className="animate-spin text-primary" size={48} />
      </div>
    );
  }

  return (
    <div className="container animate-fade-in max-w-7xl mx-auto px-4">
      {/* Redesigned Premium Header Section */}
      <div className="flex justify-between items-center mb-8 flex-wrap gap-4 border-b border-white/[0.06] pb-6">
        <div>
          <h2 className="flex items-center gap-3.5 m-0 text-slate-100 text-2xl font-black tracking-tight">
            <div className="p-2.5 bg-primary/10 rounded-2xl text-primary shrink-0">
              <Bot size={24} />
            </div>
            AI Agent Configuration
          </h2>
          <p className="text-slate-400 m-0 mt-2 text-sm leading-relaxed max-w-xl">
            Configure dynamic LLMs, encrypt sensitive API key tokens, and map generation cost matrices.
          </p>
        </div>
        <button
          onClick={handleAddAgent}
          className="btn btn-primary flex items-center gap-2 py-3 px-5 text-xs font-bold uppercase tracking-wider shadow-lg shadow-primary/20 hover:scale-[1.02] active:scale-95 transition-all outline-none cursor-pointer"
        >
          <Plus size={16} strokeWidth={2.5} /> Add AI Agent
        </button>
      </div>

      {agents.length === 0 ? (
        <div className="glass p-16 text-center text-slate-500 rounded-3xl flex flex-col items-center gap-4 max-w-xl mx-auto border border-white/[0.06]">
          <div className="p-4 bg-white/5 rounded-full text-slate-400">
            <Bot size={40} />
          </div>
          <h3 className="text-slate-200 font-bold m-0">No AI agents configured</h3>
          <p className="text-slate-400 text-xs leading-relaxed m-0">
            Get started by creating your first AI agent. It can be immediately mapped to any document generation persona.
          </p>
          <button
            onClick={handleAddAgent}
            className="btn btn-primary mt-2 flex items-center gap-2 py-2.5 px-4 text-xs font-semibold"
          >
            <Plus size={14} /> Add AI Agent
          </button>
        </div>
      ) : (
        /* Redesigned 2-Column Master-Detail Grid Layout */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* ==================== LEFT COLUMN (Master List) ==================== */}
          <div className="lg:col-span-4 flex flex-col gap-5 h-full">
            <div className="glass p-4 rounded-3xl border border-white/[0.06] flex flex-col gap-2.5">
              <div className="text-[10px] text-slate-400 font-extrabold tracking-widest uppercase mb-1 px-2.5 flex justify-between items-center">
                <span>Configured Agents</span>
                <span className="bg-white/5 px-2 py-0.5 rounded-full text-[9px] font-normal text-slate-400">
                  Page {page} of {totalPages}
                </span>
              </div>

              {/* Master List items */}
              <div className="flex flex-col gap-2.5">
                {agents.map(a => {
                  const isActive = a.id === activeAgentId;
                  const isNew = a.id.startsWith('new-');
                  const isDirty = dirtyIds.has(a.id);

                  return (
                    <button
                      key={a.id}
                      onClick={() => setActiveAgentId(a.id)}
                      className={`w-full text-left p-4 rounded-2xl border transition-all duration-300 flex items-center gap-3.5 outline-none cursor-pointer group ${
                        isActive
                          ? 'bg-primary/10 border-primary shadow-lg shadow-primary/5 scale-[1.01]'
                          : 'bg-white/[0.02] hover:bg-white/[0.05] border-white/[0.05] hover:border-white/10'
                      }`}
                    >
                      <div
                        className={`p-2.5 rounded-xl shrink-0 transition-all ${
                          isActive ? 'bg-primary/20 text-primary' : 'bg-white/5 text-slate-400 group-hover:text-slate-200'
                        }`}
                      >
                        <Bot size={16} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4
                            className={`m-0 text-sm font-extrabold truncate ${
                              isActive ? 'text-slate-100' : 'text-slate-300 group-hover:text-slate-100'
                            }`}
                          >
                            {a.name || <span className="italic text-slate-500 font-normal">Untitled Agent</span>}
                          </h4>
                          {isNew && (
                            <span className="bg-sky-500/15 border border-sky-500/30 text-sky-400 text-[8px] font-extrabold px-1.5 py-0.5 rounded-full uppercase tracking-wider shrink-0 select-none">
                              New
                            </span>
                          )}
                          {isDirty && !isNew && (
                            <span className="bg-amber-500/15 border border-amber-500/30 text-amber-400 text-[8px] font-extrabold px-1.5 py-0.5 rounded-full uppercase tracking-wider shrink-0 select-none">
                              Unsaved
                            </span>
                          )}
                        </div>
                        <p className="m-0 mt-1 text-[11px] text-slate-400 truncate leading-relaxed">
                          {a.model || <span className="italic text-slate-500 font-normal">No model configured</span>}
                        </p>
                      </div>
                      <ChevronRight
                        size={14}
                        className={`shrink-0 transition-all ${
                          isActive ? 'text-primary translate-x-0.5' : 'text-slate-600 group-hover:text-slate-400'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>

              {/* Sleek Pagination Controls inside Left Panel */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between mt-4 pt-3.5 border-t border-white/[0.06] px-1.5">
                  <button
                    onClick={() => handlePageChange(page - 1)}
                    disabled={page === 1}
                    className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/[0.08] text-slate-400 hover:text-white disabled:opacity-20 disabled:hover:bg-white/5 disabled:cursor-not-allowed transition-all"
                    title="Previous Page"
                  >
                    <ChevronLeft size={14} strokeWidth={2.5} />
                  </button>

                  <div className="flex gap-1.5 items-center">
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
                      <button
                        key={p}
                        onClick={() => handlePageChange(p)}
                        className={`w-7 h-7 text-[11px] font-extrabold rounded-xl transition-all ${
                          p === page
                            ? 'bg-primary text-white shadow-md shadow-primary/25 scale-105'
                            : 'bg-white/5 border border-white/[0.06] text-slate-400 hover:text-slate-200 hover:bg-white/10'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>

                  <button
                    onClick={() => handlePageChange(page + 1)}
                    disabled={page === totalPages}
                    className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/[0.08] text-slate-400 hover:text-white disabled:opacity-20 disabled:hover:bg-white/5 disabled:cursor-not-allowed transition-all"
                    title="Next Page"
                  >
                    <ChevronRight size={14} strokeWidth={2.5} />
                  </button>
                </div>
              )}
            </div>

            {/* Quick stats / Helper box under list */}
            <div className="glass p-5 rounded-3xl border border-white/[0.05] bg-gradient-to-br from-white/[0.01] to-transparent text-[11px] text-slate-400 leading-relaxed flex items-start gap-2.5">
              <Sparkles size={16} className="text-primary shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-slate-300 block mb-0.5">Secure Persona Engine</span>
                All API keys are securely encrypted symmetrically at the database layer. Cost rates are dynamically mapped to dashboard token consumption panels.
              </div>
            </div>
          </div>

          {/* ==================== RIGHT COLUMN (Detailed Editor) ==================== */}
          <div className="lg:col-span-8">
            {activeAgent ? (
              <div
                className={`glass w-full p-8 rounded-[1.8rem] relative border transition-all duration-300 ${
                  activeAgent.id.startsWith('new-')
                    ? 'border-primary/30 shadow-[0_0_20px_rgba(14,165,233,0.06)]'
                    : 'border-white/[0.06]'
                }`}
              >
                {/* Editor Header */}
                <div className="flex justify-between items-center mb-6 pb-4 border-b border-white/[0.06]">
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-bold uppercase tracking-widest text-primary">
                      {activeAgent.id.startsWith('new-') ? 'Create Agent Configuration' : 'Update Agent Configuration'}
                    </span>
                    {dirtyIds.has(activeAgent.id) && (
                      <span className="bg-amber-500/10 text-amber-400 border border-amber-500/20 text-[9px] font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider select-none animate-pulse">
                        Unsaved Changes
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-col gap-6">
                  {/* Name + Model Name Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div className="md:col-span-1">
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2.5">
                        Agent Name <span className="text-primary">*</span>
                      </label>
                      <input
                        type="text"
                        value={activeAgent.name}
                        onChange={e => updateAgentField('name', e.target.value)}
                        placeholder="e.g. gpt-4o-mini"
                        className="w-full text-sm font-semibold p-3.5 bg-slate-950/20 border-white/10 rounded-xl focus:border-primary/50 transition-all outline-none"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2.5">
                        Model Name <span className="text-slate-500 font-normal">(provider/model-name)</span> <span className="text-primary">*</span>
                      </label>
                      <input
                        type="text"
                        value={activeAgent.model}
                        onChange={e => updateAgentField('model', e.target.value)}
                        placeholder="e.g. openai/gpt-4o"
                        className={`w-full text-sm p-3.5 bg-slate-950/20 rounded-xl focus:border-primary/50 transition-all outline-none ${
                          isModelFormatInvalid(activeAgent.model) ? 'border-red-500 ring-2 ring-red-500/20' : 'border-white/10'
                        }`}
                      />
                      {isModelFormatInvalid(activeAgent.model) && (
                        <p className="text-red-500 text-xs mt-1.5 flex items-center gap-1">
                          <AlertCircle size={12} /> Must include a slash, e.g. <strong>openai/gpt-4o</strong>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* API Key */}
                  <div>
                    <label className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-400 mb-2.5">
                      <Key size={14} className="text-primary" /> API Key <span className="text-primary">*</span>
                    </label>
                    <input
                      type="text"
                      autoComplete="off"
                      data-lpignore="true"
                      data-form-type="other"
                      placeholder={activeAgent.id.startsWith('new-') ? 'sk-or-...' : 'Leave blank to keep existing key'}
                      value={activeAgent.apiKey || ''}
                      onChange={e => updateAgentField('apiKey', e.target.value)}
                      className="w-full text-sm p-3.5 bg-slate-950/20 border-white/10 rounded-xl focus:border-primary/50 transition-all outline-none"
                      style={{ WebkitTextSecurity: 'disc' } as React.CSSProperties}
                    />
                    {!activeAgent.id.startsWith('new-') && (
                      <p className="text-slate-500 text-xs mt-2 px-1">
                        Showing masked key. Type a new key only if you want to replace it.
                      </p>
                    )}
                  </div>

                  {/* Token Costs */}
                  <div className="grid grid-cols-2 gap-6 max-w-md">
                    <div>
                      <label className="block mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                        Input / 1M Tokens ($)
                      </label>
                      <input
                        type="number"
                        step="0.0001"
                        min="0"
                        placeholder="0.00"
                        value={activeAgent.inputTokenCostPerMillion ?? 0}
                        onChange={e => updateAgentField('inputTokenCostPerMillion', parseFloat(e.target.value) || 0)}
                        className="w-full text-sm p-3.5 bg-slate-950/20 border-white/10 rounded-xl focus:border-primary/50 transition-all outline-none"
                      />
                    </div>
                    <div>
                      <label className="block mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                        Output / 1M Tokens ($)
                      </label>
                      <input
                        type="number"
                        step="0.0001"
                        min="0"
                        placeholder="0.00"
                        value={activeAgent.outputTokenCostPerMillion ?? 0}
                        onChange={e => updateAgentField('outputTokenCostPerMillion', parseFloat(e.target.value) || 0)}
                        className="w-full text-sm p-3.5 bg-slate-950/20 border-white/10 rounded-xl focus:border-primary/50 transition-all outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Editor Footer Actions */}
                <div className="mt-8 pt-6 border-t border-white/[0.06] flex justify-between items-center">
                  <button
                    onClick={handleDeleteActiveAgent}
                    className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 hover:border-red-500/30 text-red-400 hover:text-red-300 py-3.5 px-6 rounded-2xl transition-all cursor-pointer outline-none"
                    title="Delete AI Agent Profile"
                  >
                    <Trash2 size={15} /> Delete Agent
                  </button>

                  <button
                    onClick={handleSaveActiveAgent}
                    disabled={
                      savingIds.has(activeAgent.id) ||
                      (!dirtyIds.has(activeAgent.id) && !activeAgent.id.startsWith('new-'))
                    }
                    className="btn btn-primary py-3.5 px-7 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider outline-none cursor-pointer disabled:opacity-30 disabled:scale-100 disabled:cursor-not-allowed shadow-lg hover:scale-[1.02] active:scale-95 transition-all"
                  >
                    {savingIds.has(activeAgent.id) ? (
                      <Loader2 className="animate-spin" size={16} />
                    ) : (
                      <Save size={16} />
                    )}
                    {savingIds.has(activeAgent.id)
                      ? 'Saving...'
                      : savedIds.has(activeAgent.id)
                        ? 'Saved'
                        : 'Save Agent'}
                  </button>
                </div>
              </div>
            ) : (
              /* Fallback Detail State when agent is null */
              <div className="glass p-16 text-center text-slate-500 rounded-[1.8rem] border border-white/[0.06] h-full flex flex-col justify-center items-center gap-4">
                <Bot size={40} className="text-slate-600" />
                <span className="text-sm font-semibold text-slate-300">Select an AI agent from the list to configure.</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};