import { useState, useEffect, useCallback } from 'react';
import { History, FileText, Calendar, Clock, User, Download, Loader2, Search, Zap, Cpu, ChevronLeft, ChevronRight } from 'lucide-react';
import { useAuthStore } from '../../../stores/authStore';
import { projectsApi } from '../api/api';
import type { Artifact } from '../types/types';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;
const HISTORY_PER_PAGE = 6;

interface PaginatedArtifacts {
  items: Artifact[];
  total: number;
  page: number;
  limit: number;
  pages: number;
}

// ── Reusable pagination ───────────────────────────────────────────────────────
const Pagination = ({
  page, pages, total, limit, onPageChange,
}: { page: number; pages: number; total: number; limit: number; onPageChange: (p: number) => void }) => {
  if (pages <= 1) return null;
  const start = (page - 1) * limit + 1;
  const end = Math.min(page * limit, total);
  return (
    <div className="flex items-center justify-between mt-8 pt-5 border-t border-white/[0.06]">
      <span className="text-xs text-slate-500">{start}–{end} of {total} artifacts</span>
      <div className="flex items-center gap-1.5">
        <button onClick={() => onPageChange(page - 1)} disabled={page <= 1}
          className="p-2 rounded-xl bg-white/5 border border-white/[0.08] text-slate-400 hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed transition-all outline-none">
          <ChevronLeft size={15} />
        </button>
        {Array.from({ length: pages }, (_, i) => i + 1)
          .filter(p => p === 1 || p === pages || Math.abs(p - page) <= 1)
          .reduce<(number | '…')[]>((acc, p, idx, arr) => {
            if (idx > 0 && (p as number) - (arr[idx - 1] as number) > 1) acc.push('…');
            acc.push(p);
            return acc;
          }, [])
          .map((p, i) => p === '…' ? (
            <span key={`e-${i}`} className="text-slate-600 text-xs px-1">…</span>
          ) : (
            <button key={p} onClick={() => onPageChange(p as number)}
              className={`w-8 h-8 rounded-xl text-xs font-bold transition-all outline-none border ${page === p ? 'bg-primary text-white border-primary shadow-lg shadow-primary/20' : 'bg-white/5 border-white/[0.08] text-slate-400 hover:text-white hover:bg-white/10'}`}>
              {p}
            </button>
          ))}
        <button onClick={() => onPageChange(page + 1)} disabled={page >= pages}
          className="p-2 rounded-xl bg-white/5 border border-white/[0.08] text-slate-400 hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed transition-all outline-none">
          <ChevronRight size={15} />
        </button>
      </div>
    </div>
  );
};

export const HistoryView = () => {
  const [data, setData] = useState<PaginatedArtifacts>({ items: [], total: 0, page: 1, limit: HISTORY_PER_PAGE, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [pageLoading, setPageLoading] = useState(false);
  const [downloadingArtifactId, setDownloadingArtifactId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const session = useAuthStore(state => state.session);

  const fetchPage = useCallback(async (page: number, silent = false) => {
    if (silent) setPageLoading(true); else setLoading(true);
    try {
      const result = await projectsApi.getArtifactHistory(page, HISTORY_PER_PAGE);
      setData(result);
    } catch (error) {
      console.error('Failed to fetch history', error);
    } finally {
      setLoading(false);
      setPageLoading(false);
    }
  }, []);

  useEffect(() => {
    if (session?.access_token) fetchPage(1);
  }, [session, fetchPage]);

  const handlePageChange = (p: number) => fetchPage(p, true);

  // Client-side search filters only current page items
  const filteredItems = data.items.filter(art =>
    art.artifact_type.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (art.content || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    (art.client_name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    (art.generated_by || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    (art.agent_name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    (art.model || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  const downloadArtifact = async (art: Artifact) => {
    setDownloadingArtifactId(art.id);
    try {
      const response = await fetch(`${API_BASE_URL}/artifacts/${art.id}/download`, {
        headers: { Authorization: `Bearer ${session?.access_token}` },
      });
      if (!response.ok) throw new Error('Failed to fetch download');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const timestamp = new Date(art.created_at).toISOString().replace(/[-:T]/g, '').slice(0, 14);
      const safeClientName = (art.client_name || 'Client').replace(/\s+/g, '_');
      const safeDocName = art.artifact_type.replace(/\s+/g, '_');
      a.download = `${safeClientName}_${safeDocName}_${timestamp}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Download failed', error);
      alert('Failed to download document.');
    } finally {
      setDownloadingArtifactId(null);
    }
  };

  // Metrics derived from current page items (agent/user stats are indicative, total comes from server)
  const agentCounts: Record<string, number> = {};
  const userCounts: Record<string, number> = {};
  data.items.forEach(art => {
    if (art.agent_name) agentCounts[art.agent_name] = (agentCounts[art.agent_name] || 0) + 1;
    if (art.generated_by) userCounts[art.generated_by] = (userCounts[art.generated_by] || 0) + 1;
  });
  const mostUsedAgent = Object.entries(agentCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Default Indexer';
  const mostUsedAgentCount = Object.entries(agentCounts).sort((a, b) => b[1] - a[1])[0]?.[1] || 0;
  const topUser = Object.entries(userCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'System Pipeline';
  const topUserCount = Object.entries(userCounts).sort((a, b) => b[1] - a[1])[0]?.[1] || 0;
  const totalTokens = data.items.reduce((acc, art) => acc + (art.accurate_tokens || art.total_tokens || 0), 0);

  if (loading) {
    return (
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50">
        <div className="bg-secondary border border-primary/20 rounded-lg p-12 shadow-2xl text-center max-w-sm">
          <div className="flex justify-center mb-6">
            <div className="relative w-16 h-16">
              <Loader2 className="w-16 h-16 text-primary animate-spin" />
              <History className="w-6 h-6 text-primary absolute inset-0 m-auto opacity-60" />
            </div>
          </div>
          <h3 className="text-xl font-semibold text-white mb-2">Loading History</h3>
          <p className="text-slate-300 mb-1">Fetching generation records</p>
          <div className="mt-6 flex justify-center gap-1">
            {[0, 150, 300].map(d => <div key={d} className="w-2 h-2 bg-primary rounded-full animate-bounce" style={{ animationDelay: `${d}ms` }} />)}
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {downloadingArtifactId && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 animate-fade-in">
          <div className="bg-secondary border border-primary/20 rounded-lg p-12 shadow-2xl text-center max-w-sm">
            <div className="flex justify-center mb-6">
              <div className="relative w-16 h-16">
                <Loader2 className="w-16 h-16 text-primary animate-spin" />
                <Download className="w-6 h-6 text-primary absolute inset-0 m-auto opacity-60" />
              </div>
            </div>
            <h3 className="text-xl font-semibold text-white mb-2">Preparing Download</h3>
            <p className="text-slate-300 mb-1">Converting to PDF</p>
            <div className="mt-6 flex justify-center gap-1">
              {[0, 150, 300].map(d => <div key={d} className="w-2 h-2 bg-primary rounded-full animate-bounce" style={{ animationDelay: `${d}ms` }} />)}
            </div>
          </div>
        </div>
      )}

      <div className="container animate-fade-in pb-16">
        <div className="flex justify-between items-start mb-10 flex-wrap gap-6">
          <div className="flex-1 min-w-[300px]">
            <h2 className="flex items-center gap-3 m-0">
              <History className="text-primary" /> Generation History & Audit Trails
            </h2>
            <p className="text-muted m-0 mt-2 text-base">
              Review AI Agent usage, track generator credentials, and audit token analytics.
            </p>
          </div>
          <div className="relative w-full lg:max-w-[320px]">
            <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              placeholder="Search on this page…"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="pl-11 w-full"
            />
          </div>
        </div>

        {/* Metric cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 mb-10">
          <div className="glass p-5 rounded-2xl text-center">
            <h4 className="text-muted m-0 text-[0.75rem] uppercase tracking-wider">Total Documents</h4>
            <p className="text-[2rem] font-bold my-2 text-[var(--primary)]">{data.total}</p>
          </div>
          <div className="glass p-5 rounded-2xl text-center">
            <h4 className="text-muted m-0 text-[0.75rem] uppercase tracking-wider">Most Used Agent</h4>
            <p className="text-[1.3rem] font-bold my-2 text-violet-400 truncate" title={mostUsedAgent}>{mostUsedAgent}</p>
            <span className="text-[0.75rem] text-[var(--text-muted)]">{mostUsedAgentCount} invocations</span>
          </div>
          <div className="glass p-5 rounded-2xl text-center">
            <h4 className="text-muted m-0 text-[0.75rem] uppercase tracking-wider">Top Generator</h4>
            <p className="text-[1.1rem] font-bold my-2 text-emerald-400 truncate" title={topUser}>{topUser}</p>
            <span className="text-[0.75rem] text-[var(--text-muted)]">{topUserCount} documents</span>
          </div>
          <div className="glass p-5 rounded-2xl text-center">
            <h4 className="text-muted m-0 text-[0.75rem] uppercase tracking-wider">Total Tokens</h4>
            <p className="text-[1.8rem] font-bold my-2 text-amber-500">{totalTokens.toLocaleString()}</p>
          </div>
        </div>

        {/* List */}
        <div className="flex flex-col gap-5 relative">
          {pageLoading && (
            <div className="absolute inset-0 bg-black/30 backdrop-blur-[2px] rounded-2xl z-10 flex items-center justify-center">
              <Loader2 className="animate-spin text-primary" size={32} />
            </div>
          )}

          {filteredItems.map(art => (
            <div key={art.id} className="glass doc-card p-5 rounded-2xl flex justify-between items-center flex-wrap gap-5">
              <div className="flex gap-5 items-center flex-1 min-w-[min(100%,200px)]">
                <div className="bg-[var(--primary-glow)] p-3.5 rounded-xl text-[var(--primary)] shrink-0">
                  <FileText size={22} />
                </div>
                <div className="flex-1">
                  <h3 className="m-0 text-base flex items-center gap-2 flex-wrap">
                    {art.artifact_type}
                    <span className={`text-[0.65rem] px-1.5 py-0.5 rounded font-bold uppercase ${art.is_regeneration ? 'bg-amber-500/20 text-amber-500' : 'bg-[var(--primary)]/20 text-[var(--primary)]'}`}>
                      [{art.is_regeneration ? 'Regeneration' : 'Generation'}]
                    </span>
                    {art.agent_name && (
                      <span className="text-[0.7rem] px-2 py-0.5 rounded-full bg-violet-500/15 text-violet-400 border border-violet-500/25 font-medium inline-flex items-center gap-1">
                        <Cpu size={10} /> {art.agent_name}
                      </span>
                    )}
                  </h3>
                  <div className="flex gap-3 mt-1.5 flex-wrap gap-y-1.5">
                    <span className="text-muted text-xs flex items-center gap-1.5"><Calendar size={11} /> {new Date(art.created_at).toLocaleDateString()}</span>
                    <span className="text-muted text-xs flex items-center gap-1.5"><Clock size={11} /> {new Date(art.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    <span className="text-muted text-xs flex items-center gap-1.5"><User size={11} /> <strong>Client:</strong> {art.client_name || 'System'}</span>
                    {art.project_name && (
                      <span className="text-muted text-xs flex items-center gap-1.5"><FileText size={11} className="text-[var(--text-secondary)]" /> <strong>Project:</strong> {art.project_name}</span>
                    )}
                    {((art.accurate_tokens || art.total_tokens) ?? 0) > 0 && (
                      <span className="text-xs flex items-center gap-1.5 text-amber-400 font-semibold">
                        <Zap size={11} /> {(art.accurate_tokens || art.total_tokens)!.toLocaleString()} tokens
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex gap-3 w-full lg:w-auto">
                <button
                  onClick={() => downloadArtifact(art)}
                  disabled={downloadingArtifactId !== null}
                  className={`btn btn-secondary py-2.5 px-5 rounded-lg text-sm flex items-center justify-center gap-2 w-full lg:w-auto ${downloadingArtifactId !== null ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                  <Download size={15} /> Download
                </button>
              </div>
            </div>
          ))}

          {filteredItems.length === 0 && !pageLoading && (
            <div className="text-center py-20 bg-[var(--surface-light)] rounded-2xl border-2 border-dashed border-[var(--surface-border)]">
              <History size={44} className="text-muted mx-auto mb-4 opacity-40" />
              <h3 className="text-muted">No artifacts found matching your criteria.</h3>
            </div>
          )}
        </div>

        <Pagination
          page={data.page}
          pages={data.pages}
          total={data.total}
          limit={data.limit}
          onPageChange={handlePageChange}
        />
      </div>
    </>
  );
};
