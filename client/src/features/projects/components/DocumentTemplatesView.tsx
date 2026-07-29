import { useState, useEffect } from 'react';
import {
  Plus,
  Loader2,
  Trash2,
  Save,
  Info,
  Bot,
  FileCode,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  FileText
} from 'lucide-react';
import { projectsApi } from '../api/api';
import { useModal } from '../../../components/ui/Modal';
import { Dropdown } from '../../../components/ui/Dropdown';
import type { Agent } from '../../../types';
import type { Template } from '../types/types';

export const DocumentTemplatesView = () => {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);

  // Pagination states
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  // Status track states
  const [dirtyIds, setDirtyIds] = useState<Set<string>>(new Set());
  const [savingIds, setSavingIds] = useState<Set<string>>(new Set());
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());

  const { alert: showAlert } = useModal();

  const fetchPage = async (pageNumber: number, overrideTemplates?: Template[]) => {
    try {
      const [agentData, paginatedData] = await Promise.all([
        projectsApi.getAgents(),
        projectsApi.getTemplates(pageNumber, 4)
      ]);

      setAgents(agentData);

      const templatesToFilter = overrideTemplates || templates;
      const unsaved = templatesToFilter.filter(t => t.id.startsWith('new-'));
      
      let serverItems: Template[] = [];
      let totalP = 1;
      let curPage = 1;

      if (Array.isArray(paginatedData)) {
        // Fallback: If server returned a raw array, perform client-side pagination/slicing
        const allItems = paginatedData.map((t: any) => ({
          ...t,
          agent_id: t.agent_id || ''
        }));
        const total = allItems.length;
        totalP = Math.max(1, Math.ceil(total / 4));
        curPage = Math.min(pageNumber, totalP);
        
        const start = (curPage - 1) * 4;
        serverItems = allItems.slice(start, start + 4);
      } else if (paginatedData && Array.isArray(paginatedData.items)) {
        // Primary: Server returned paginated object structure
        serverItems = paginatedData.items.map((t: any) => ({
          ...t,
          agent_id: t.agent_id || ''
        }));
        totalP = paginatedData.pages || 1;
        curPage = paginatedData.page || 1;
      }

      const mergedTemplates = [...unsaved, ...serverItems];
      setTemplates(mergedTemplates);
      setTotalPages(totalP);
      setPage(curPage);

      // Auto select the first item if none is active or active is missing
      if (mergedTemplates.length > 0) {
        setActiveTemplateId(prev => {
          if (prev && mergedTemplates.some(t => t.id === prev)) {
            return prev;
          }
          return mergedTemplates[0].id;
        });
      } else {
        setActiveTemplateId(null);
      }
    } catch (error) {
      console.error("Failed to fetch page data", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPage(1);
  }, []);

  const handleAddTemplate = () => {
    const tempId = `new-${Date.now()}`;
    const newTemp: Template = {
      id: tempId,
      name: '',
      description: '',
      prompt: '',
      agent_id: ''
    };

    setTemplates(prev => [newTemp, ...prev]);
    setActiveTemplateId(tempId);
    setDirtyIds(prev => new Set(prev).add(tempId));
  };

  const markDirty = (id: string) => {
    setDirtyIds(prev => new Set(prev).add(id));
  };

  const activeTemplateIndex = templates.findIndex(t => t.id === activeTemplateId);
  const activeTemplate = activeTemplateIndex !== -1 ? templates[activeTemplateIndex] : null;

  const updateTemplateField = (field: keyof Template, value: string) => {
    if (!activeTemplateId || activeTemplateIndex === -1) return;
    const next = [...templates];
    next[activeTemplateIndex] = { ...next[activeTemplateIndex], [field]: value };
    setTemplates(next);
    markDirty(activeTemplateId);
    setSavedIds(prev => {
      const nextSaved = new Set(prev);
      nextSaved.delete(activeTemplateId);
      return nextSaved;
    });
  };

  const handleDeleteTemplate = async () => {
    if (!activeTemplateId || !activeTemplate) return;

    if (!activeTemplate.id.startsWith('new-')) {
      try {
        await projectsApi.deleteTemplate(activeTemplate.id);
      } catch (error) {
        console.error("Delete failed", error);
        showAlert({
          title: 'Error',
          message: 'Failed to delete document template.',
          variant: 'error'
        });
        return;
      }
    }

    const nextTemplates = templates.filter(t => t.id !== activeTemplateId);
    setTemplates(nextTemplates);

    setDirtyIds(prev => {
      const next = new Set(prev);
      next.delete(activeTemplateId);
      return next;
    });
    setSavingIds(prev => {
      const next = new Set(prev);
      next.delete(activeTemplateId);
      return next;
    });
    setSavedIds(prev => {
      const next = new Set(prev);
      next.delete(activeTemplateId);
      return next;
    });

    showAlert({
      title: 'Success',
      message: 'Document template deleted successfully.',
      variant: 'success'
    });

    setLoading(true);
    // Reload active page to fill slots or reset index
    await fetchPage(page, nextTemplates);
  };

  const handleSaveTemplate = async () => {
    if (!activeTemplateId || !activeTemplate) return;

    if (!activeTemplate.name.trim()) {
      showAlert({
        title: 'Validation Error',
        message: 'Please provide a document name.',
        variant: 'error'
      });
      return;
    }

    if (!activeTemplate.prompt.trim()) {
      showAlert({
        title: 'Validation Error',
        message: 'Please provide an AI generation prompt.',
        variant: 'error'
      });
      return;
    }

    const isNew = activeTemplate.id.startsWith('new-');
    const templateId = activeTemplate.id;

    setSavingIds(prev => new Set(prev).add(templateId));
    try {
      let saved: Template;
      if (isNew) {
        const { id, ...data } = activeTemplate;
        saved = await projectsApi.createTemplate(data);
      } else {
        saved = await projectsApi.updateTemplate(activeTemplate.id, activeTemplate);
      }

      setDirtyIds(prev => {
        const next = new Set(prev);
        next.delete(templateId);
        return next;
      });
      setSavedIds(prev => new Set(prev).add(saved.id));

      setTimeout(() => {
        setSavedIds(prev => {
          const next = new Set(prev);
          next.delete(saved.id);
          return next;
        });
      }, 2500);

      showAlert({
        title: 'Success',
        message: 'Document template saved successfully.',
        variant: 'success'
      });

      setLoading(true);
      if (isNew) {
        const nextTemplates = templates.filter(t => t.id !== templateId);
        setTemplates(nextTemplates);
        await fetchPage(1, nextTemplates);
        setActiveTemplateId(saved.id);
      } else {
        await fetchPage(page);
      }
    } catch (error: any) {
      console.error("Save failed", error);
      showAlert({
        title: 'Error',
        message: error.message || 'Failed to save document template.',
        variant: 'error'
      });
    } finally {
      setSavingIds(prev => {
        const next = new Set(prev);
        next.delete(templateId);
        return next;
      });
    }
  };

  const handlePageChange = async (newPage: number) => {
    if (newPage < 1 || newPage > totalPages) return;
    setLoading(true);
    await fetchPage(newPage);
  };

  if (loading && templates.length === 0) {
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
              <FileCode size={24} />
            </div>
            Document Type Definitions
          </h2>
          <p className="text-slate-400 m-0 mt-2 text-sm leading-relaxed max-w-xl">
            Define dynamic document schemas, configure custom instructions, and map targeted generative AI agents.
          </p>
        </div>
        <button
          onClick={handleAddTemplate}
          className="btn btn-primary flex items-center gap-2 py-3 px-5 text-xs font-bold uppercase tracking-wider shadow-lg shadow-primary/20 hover:scale-[1.02] active:scale-95 transition-all outline-none cursor-pointer"
        >
          <Plus size={16} strokeWidth={2.5} /> Add Document Type
        </button>
      </div>

      {templates.length === 0 ? (
        <div className="glass p-16 text-center text-slate-500 rounded-3xl flex flex-col items-center gap-4 max-w-xl mx-auto border border-white/[0.06]">
          <div className="p-4 bg-white/5 rounded-full text-slate-400">
            <FileCode size={40} />
          </div>
          <h3 className="text-slate-200 font-bold m-0">No document templates configured</h3>
          <p className="text-slate-400 text-xs leading-relaxed m-0">
            Get started by creating your first document definition. It will be immediately available in the document generation pipeline.
          </p>
          <button
            onClick={handleAddTemplate}
            className="btn btn-primary mt-2 flex items-center gap-2 py-2.5 px-4 text-xs font-semibold"
          >
            <Plus size={14} /> Add Document Type
          </button>
        </div>
      ) : (
        /* Redesigned 2-Column Master-Detail Grid Layout */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* ==================== LEFT COLUMN (Master List) ==================== */}
          <div className="lg:col-span-4 flex flex-col gap-5 h-full">
            <div className="glass p-4 rounded-3xl border border-white/[0.06] flex flex-col gap-2.5">
              <div className="text-[10px] text-slate-400 font-extrabold tracking-widest uppercase mb-1 px-2.5 flex justify-between items-center">
                <span>Active Definitions</span>
                <span className="bg-white/5 px-2 py-0.5 rounded-full text-[9px] font-normal text-slate-400">
                  Page {page} of {totalPages}
                </span>
              </div>

              {/* Master List items */}
              <div className="flex flex-col gap-2.5">
                {templates.map(t => {
                  const isActive = t.id === activeTemplateId;
                  const isNew = t.id.startsWith('new-');
                  const isDirty = dirtyIds.has(t.id);

                  return (
                    <button
                      key={t.id}
                      onClick={() => setActiveTemplateId(t.id)}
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
                        <FileText size={16} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4
                            className={`m-0 text-sm font-extrabold truncate ${
                              isActive ? 'text-slate-100' : 'text-slate-300 group-hover:text-slate-100'
                            }`}
                          >
                            {t.name || <span className="italic text-slate-500 font-normal">Untitled Document</span>}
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
                          {t.description || <span className="italic text-slate-500">No description provided</span>}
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
                <span className="font-bold text-slate-300 block mb-0.5">Template Persona Engine</span>
                Document schemas are read dynamically by the validation pipelines. Assigned agents define core system prompts and structure mappings.
              </div>
            </div>
          </div>

          {/* ==================== RIGHT COLUMN (Detailed Editor) ==================== */}
          <div className="lg:col-span-8">
            {activeTemplate ? (
              <div
                className={`glass w-full p-8 rounded-[1.8rem] relative border transition-all duration-300 ${
                  activeTemplate.id.startsWith('new-')
                    ? 'border-primary/30 shadow-[0_0_20px_rgba(14,165,233,0.06)]'
                    : 'border-white/[0.06]'
                }`}
              >
                {/* Editor Header */}
                <div className="flex justify-between items-center mb-6 pb-4 border-b border-white/[0.06]">
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-bold uppercase tracking-widest text-primary">
                      {activeTemplate.id.startsWith('new-') ? 'Create Schema Definition' : 'Update Schema Definition'}
                    </span>
                    {dirtyIds.has(activeTemplate.id) && (
                      <span className="bg-amber-500/10 text-amber-400 border border-amber-500/20 text-[9px] font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider select-none animate-pulse">
                        Unsaved Changes
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-col gap-6">
                  {/* Name + Description Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div className="md:col-span-1">
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2.5">
                        Document Name <span className="text-primary">*</span>
                      </label>
                      <input
                        type="text"
                        value={activeTemplate.name}
                        onChange={e => updateTemplateField('name', e.target.value)}
                        placeholder="e.g. BRD, SOW"
                        className="w-full text-sm font-semibold p-3.5 bg-slate-950/20 border-white/10 rounded-xl focus:border-primary/50 transition-all outline-none"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2.5">
                        Description
                      </label>
                      <input
                        type="text"
                        value={activeTemplate.description}
                        onChange={e => updateTemplateField('description', e.target.value)}
                        placeholder="e.g. Business Requirements Document"
                        className="w-full text-sm p-3.5 bg-slate-950/20 border-white/10 rounded-xl focus:border-primary/50 transition-all outline-none"
                      />
                    </div>
                  </div>

                  {/* AI Agent Selection */}
                  <div>
                    <label className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-400 mb-2.5">
                      <Bot size={14} className="text-primary" /> Assigned AI Agent
                    </label>
                    <div className="glass-input p-0.5 rounded-xl max-w-md">
                      <Dropdown
                        options={[
                          { value: '', label: 'Select AI Agent (Optional)' },
                          ...agents.map(agent => ({ value: agent.id, label: `${agent.name} — ${agent.model}` }))
                        ]}
                        value={activeTemplate.agent_id || ''}
                        placeholder="Select AI Agent"
                        onChange={val => updateTemplateField('agent_id', val)}
                      />
                    </div>
                  </div>

                  {/* AI Generation Prompt Textarea */}
                  <div>
                    <label className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-400 mb-2.5">
                      <Info size={14} className="text-primary" /> AI Generation Prompt <span className="text-primary">*</span>
                    </label>
                    <textarea
                      rows={10}
                      value={activeTemplate.prompt}
                      onChange={e => updateTemplateField('prompt', e.target.value)}
                      placeholder="Describe exactly how the AI should generate this document, including rules, layout structure, and instructions..."
                      className="w-full bg-slate-950/40 border border-white/10 rounded-2xl p-4 focus:border-primary/50 transition-all custom-scrollbar text-sm leading-relaxed text-slate-200 font-normal outline-none"
                    />
                  </div>
                </div>

                {/* Editor Footer Actions */}
                <div className="mt-8 pt-6 border-t border-white/[0.06] flex justify-between items-center">
                  <button
                    onClick={handleDeleteTemplate}
                    className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 hover:border-red-500/30 text-red-400 hover:text-red-300 py-3.5 px-6 rounded-2xl transition-all cursor-pointer outline-none"
                    title="Delete Document Schema"
                  >
                    <Trash2 size={15} /> Delete Template
                  </button>

                  <button
                    onClick={handleSaveTemplate}
                    disabled={
                      savingIds.has(activeTemplate.id) ||
                      (!dirtyIds.has(activeTemplate.id) && !activeTemplate.id.startsWith('new-'))
                    }
                    className="btn btn-primary py-3.5 px-7 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider outline-none cursor-pointer disabled:opacity-30 disabled:scale-100 disabled:cursor-not-allowed shadow-lg hover:scale-[1.02] active:scale-95 transition-all"
                  >
                    {savingIds.has(activeTemplate.id) ? (
                      <Loader2 className="animate-spin" size={16} />
                    ) : (
                      <Save size={16} />
                    )}
                    {savingIds.has(activeTemplate.id)
                      ? 'Saving...'
                      : savedIds.has(activeTemplate.id)
                        ? 'Saved'
                        : 'Save Template'}
                  </button>
                </div>
              </div>
            ) : (
              /* Fallback Detail State when template is null */
              <div className="glass p-16 text-center text-slate-500 rounded-[1.8rem] border border-white/[0.06] h-full flex flex-col justify-center items-center gap-4">
                <FileCode size={40} className="text-slate-600" />
                <span className="text-sm font-semibold text-slate-300">Select a document schema from the list to edit.</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
