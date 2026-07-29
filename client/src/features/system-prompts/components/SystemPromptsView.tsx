import { useState, useEffect } from 'react';
import { Terminal, Save, AlertCircle, Loader2, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { systemPromptsApi } from '../api/api';
import type { SystemPrompt } from '../types/types';

export const SystemPromptsView = () => {
  const [prompts, setPrompts] = useState<SystemPrompt[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [selectedPromptId, setSelectedPromptId] = useState<string | null>(null);

  // Pagination states
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const fetchPrompts = async (pageNumber: number) => {
    try {
      setLoading(true);
      setError(null);
      const paginatedData = await systemPromptsApi.getPrompts(pageNumber, 4);

      let serverItems: SystemPrompt[] = [];
      let totalP = 1;
      let curPage = 1;

      if (Array.isArray(paginatedData)) {
        // Fallback: If server returned a raw array, perform client-side pagination/slicing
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

      setPrompts(serverItems);
      setTotalPages(totalP);
      setPage(curPage);

      // Auto select the first item if none is active or active is missing
      if (serverItems.length > 0) {
        setSelectedPromptId(prev => {
          if (prev && serverItems.some(p => p.id === prev)) {
            return prev;
          }
          return serverItems[0].id;
        });
      } else {
        setSelectedPromptId(null);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPrompts(1);
  }, []);

  const handlePromptChange = (id: string, newPrompt: string) => {
    setPrompts(prompts.map(p => p.id === id ? { ...p, prompt: newPrompt } : p));
  };

  const handleSave = async (prompt: SystemPrompt) => {
    try {
      setSavingId(prompt.id);
      setError(null);
      setSuccess(null);
      
      await systemPromptsApi.updatePrompt(prompt.id, prompt.prompt);

      setSuccess(`Successfully saved ${prompt.label}`);
      setTimeout(() => setSuccess(null), 3000);
      
      // Reload items to ensure sync
      await fetchPrompts(page);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSavingId(null);
    }
  };

  const handlePageChange = async (newPage: number) => {
    if (newPage < 1 || newPage > totalPages) return;
    await fetchPrompts(newPage);
  };

  if (loading && prompts.length === 0) {
    return (
      <div className="flex justify-center items-center min-h-[60vh]">
        <Loader2 className="animate-spin text-primary" size={48} />
      </div>
    );
  }

  const selectedPrompt = prompts.find(p => p.id === selectedPromptId);

  return (
    <div className="animate-fade-in p-8 h-[calc(100vh-120px)] flex flex-col max-w-7xl mx-auto w-full">
      {/* Redesigned Premium Header Section */}
      <div className="flex justify-between items-center mb-8 flex-wrap gap-4 border-b border-white/[0.06] pb-6 shrink-0">
        <div>
          <h2 className="flex items-center gap-3.5 m-0 text-slate-100 text-2xl font-black tracking-tight">
            <div className="p-2.5 bg-primary/10 rounded-2xl text-primary shrink-0">
              <Terminal size={24} />
            </div>
            System Prompts
          </h2>
          <p className="text-slate-400 m-0 mt-2 text-sm leading-relaxed max-w-xl">
            Assign foundational system instructions and critical guardrails to core AI agent pipelines.
          </p>
        </div>
      </div>

      <div className="flex flex-1 gap-8 overflow-hidden min-h-0">
        {/* ==================== LEFT SIDEBAR: PROMPT LIST ==================== */}
        <div className="w-[320px] flex flex-col gap-4 h-full shrink-0">
          <div className="glass p-4 rounded-3xl border border-white/[0.06] flex flex-col gap-2.5 flex-1 overflow-hidden min-h-0">
            <div className="text-[10px] text-slate-400 font-extrabold tracking-widest uppercase mb-1 px-2 flex justify-between items-center shrink-0">
              <span>Agent Personas</span>
              <span className="bg-white/5 px-2 py-0.5 rounded-full text-[9px] font-normal text-slate-400">
                Page {page} of {totalPages}
              </span>
            </div>

            {/* Prompt items list */}
            <div className="custom-scrollbar flex-1 flex flex-col gap-2.5 overflow-y-auto pl-1 pr-2 pt-1.5 pb-1.5">
              {prompts.map(prompt => {
                const isActive = selectedPromptId === prompt.id;

                return (
                  <button
                    key={prompt.id}
                    onClick={() => setSelectedPromptId(prompt.id)}
                    className={`w-full text-left py-3 px-4 rounded-2xl border transition-all duration-300 flex flex-col gap-1 outline-none cursor-pointer group ${
                      isActive
                        ? 'bg-primary/10 border-primary shadow-lg shadow-primary/5 scale-[1.01]'
                        : 'bg-white/[0.02] hover:bg-white/[0.05] border-white/[0.05] hover:border-white/10'
                    }`}
                  >
                    <div
                      className={`font-extrabold text-sm truncate ${
                        isActive ? 'text-[#38bdf8]' : 'text-[#f8fafc] group-hover:text-[#38bdf8]'
                      }`}
                    >
                      {prompt.label}
                    </div>
                    <div className="text-[10px] text-slate-500 font-bold uppercase tracking-widest group-hover:text-slate-400">
                      {prompt.purpose}
                    </div>
                  </button>
                );
              })}

              {prompts.length === 0 && (
                <div className="flex-1 flex justify-center items-center text-slate-500 text-xs italic text-center p-4">
                  No prompts loaded
                </div>
              )}
            </div>

            {/* Sleek Pagination Controls inside Left Panel */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between mt-4 pt-3.5 border-t border-white/[0.06] px-1 shrink-0">
                <button
                  onClick={() => handlePageChange(page - 1)}
                  disabled={page === 1}
                  className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/[0.08] text-slate-400 hover:text-white disabled:opacity-20 disabled:hover:bg-white/5 disabled:cursor-not-allowed transition-all outline-none cursor-pointer"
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

          {/* Quick info under list */}
          <div className="glass p-5 rounded-3xl border border-white/[0.05] bg-gradient-to-br from-white/[0.01] to-transparent text-[11px] text-slate-400 leading-relaxed flex items-start gap-2.5 shrink-0">
            <Sparkles size={16} className="text-primary shrink-0 mt-0.5" />
            <div>
              <span className="font-bold text-slate-300 block mb-0.5">Instruction personas</span>
              Core prompts define default prompt layers which merge directly with dynamic document type schemas during execution cycles.
            </div>
          </div>
        </div>

        {/* ==================== RIGHT COLUMN (Spacious Editor) ==================== */}
        <div className="flex-1 flex flex-col min-w-0 h-full">
          {selectedPrompt ? (
            <div className="glass flex-1 flex flex-col p-8 rounded-[1.8rem] border border-white/[0.06] overflow-hidden">
              {/* Editor Header */}
              <div className="flex justify-between items-start mb-6 pb-4 border-b border-white/[0.06] shrink-0 flex-wrap gap-4">
                <div className="min-w-0">
                  <h3 className="m-0 text-[#f8fafc] text-lg font-black tracking-tight truncate">{selectedPrompt.label}</h3>
                  <p className="m-0 mt-1.5 text-slate-400 text-xs leading-relaxed max-w-xl">{selectedPrompt.description}</p>
                </div>
                
                <div className="flex gap-4 items-center shrink-0">
                  {success && (
                    <div className="text-emerald-400 text-xs font-semibold flex items-center gap-1.5 animate-pulse">
                      <Save size={14} /> Saved!
                    </div>
                  )}
                  <button
                    onClick={() => handleSave(selectedPrompt)}
                    disabled={savingId === selectedPrompt.id}
                    className="btn btn-primary flex items-center gap-2 py-3 px-6 text-xs font-bold uppercase tracking-wider shadow-lg shadow-primary/20 hover:scale-[1.02] active:scale-95 transition-all outline-none cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {savingId === selectedPrompt.id ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                    {savingId === selectedPrompt.id ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </div>

              {error && (
                <div className="p-4 bg-red-500/10 border border-red-500/20 text-red-300 rounded-xl mb-4 text-xs flex gap-2 shrink-0">
                  <AlertCircle size={16} /> {error}
                </div>
              )}

              {/* Spacious Prompt Editor Textarea */}
              <textarea
                value={selectedPrompt.prompt}
                onChange={(e) => handlePromptChange(selectedPrompt.id, e.target.value)}
                className="custom-scrollbar flex-1 w-full p-6 bg-slate-950/40 border border-white/10 rounded-2xl text-slate-200 font-mono text-xs leading-relaxed resize-none outline-none focus:border-primary/50 transition-all custom-scrollbar"
                placeholder="Enter prompt instructions..."
                title="System Prompt Editor"
                aria-label="System Prompt Editor"
              />
            </div>
          ) : (
            <div className="glass p-16 text-center text-slate-500 rounded-[1.8rem] border border-white/[0.06] h-full flex flex-col justify-center items-center gap-4">
              <Terminal size={40} className="text-slate-600" />
              <span className="text-sm font-semibold text-slate-300">Select a prompt from the left to start editing.</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
