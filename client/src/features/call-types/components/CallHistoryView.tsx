import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Brain, Clock, ChevronRight, CheckCircle2, XCircle,
  AlertTriangle, Lightbulb, ArrowRight, Loader2, Phone,
  BarChart2, RefreshCw, Briefcase, FileText, Users, Award
} from 'lucide-react';
import { api } from '../../../lib/api';
import { PageHeader } from '../../../components/layout/PageHeader';

// ─── Interfaces ───────────────────────────────────────────────────────────────

interface Project {
  id: string;
  name: string;
  client_id: string;
  client_name: string;
  created_at: string;
  status: string;
}

interface AnalysisResult {
  what_you_did?: string;
  mistakes?: string[];
  pros?: string[];
  cons?: string[];
  avoid_next_time?: string[];
  parameter_scores?: Record<string, string>;
  overall_rating?: string;
  next_steps?: string[];
}

interface TranscriptAnalysis {
  id: string;
  document_id: string;
  project_id: string;
  document_name: string;
  call_type_id: string | null;
  call_type_name?: string;
  call_type_color?: string;
  call_type_icon?: string;
  analysis_result: any;
  model_used?: string;
  created_at: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const ratingColor = (rating: string | undefined): string => {
  if (!rating) return '#64748b';
  const num = parseFloat(rating);
  if (isNaN(num)) return '#64748b';
  if (num >= 8) return '#34d399';
  if (num >= 5) return '#facc15';
  return '#f87171';
};

const badgeStyle = (color: string) => ({
  '--theme-color': color,
  '--theme-bg': `${color}12`,
  '--theme-border': `${color}30`,
} as React.CSSProperties);

// ─── Inner Checklist Component ──────────────────────────────────────────────

const ActionableChecklist = ({ items }: { items?: string[] }) => {
  const [checkedItems, setCheckedItems] = useState<Record<number, boolean>>({});

  if (!items || items.length === 0) return null;

  const toggle = (idx: number) => {
    setCheckedItems(prev => ({ ...prev, [idx]: !prev[idx] }));
  };

  return (
    <div className="mt-4">
      <div className="flex items-center gap-[0.45rem] mb-[0.6rem]">
        <Award size={13} className="text-violet-400" />
        <span className="text-[0.73rem] font-extrabold text-slate-500 tracking-wider uppercase">
          Actionable Next Steps
        </span>
      </div>
      <div className="flex flex-col gap-[0.45rem]">
        {items.map((item, i) => {
          const isChecked = !!checkedItems[i];
          return (
            <div 
              key={i}
              onClick={() => toggle(i)}
              className={`flex items-center gap-[0.65rem] px-[0.85rem] py-[0.6rem] rounded-lg cursor-pointer transition-all duration-200 border ${
                isChecked ? 'bg-violet-500/5 border-violet-500/20' : 'bg-white/[0.02] border-white/5'
              }`}
            >
              <input 
                type="checkbox"
                checked={isChecked}
                readOnly
                className="cursor-pointer accent-violet-400"
              />
              <span className={`text-[0.83rem] transition-all duration-200 leading-[1.4] ${
                isChecked ? 'text-slate-500 line-through' : 'text-slate-300'
              }`}>
                {item}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ─── ScoreBar ─────────────────────────────────────────────────────────────────

const ScoreBar = ({ label, value }: { label: string; value: string }) => {
  const num = parseFloat(value);
  const pct = isNaN(num) ? null : Math.min(100, (num / 10) * 100);
  const color = ratingColor(value);

  return (
    <div className="mb-[0.65rem]">
      <div className="flex justify-between items-baseline mb-[0.3rem]">
        <span className="text-[0.78rem] text-slate-400 font-medium">
          {label.replace(/_/g, ' ')}
        </span>
        <span className="text-[0.78rem] font-bold" style={{ color }}>{value}</span>
      </div>
      {pct !== null && (
        <div className="h-[4px] bg-white/5 rounded-full overflow-hidden">
          <div 
            className="h-full rounded-full transition-all duration-[600ms] ease-[cubic-bezier(0.4,0,0.2,1)]" 
            style={{ width: `${pct}%`, backgroundColor: color }} 
          />
        </div>
      )}
    </div>
  );
};

// ─── BulletSection ────────────────────────────────────────────────────────────

const BulletSection = ({
  icon, title, items, color,
}: {
  icon: React.ReactNode; title: string; items?: string[]; color: string;
}) => {
  if (!items || items.length === 0) return null;
  return (
    <div className="mb-5">
      <div className="flex items-center gap-[0.45rem] mb-2.5">
        <span style={{ color }}>{icon}</span>
        <span className="text-[0.73rem] font-extrabold text-slate-500 tracking-wider uppercase">{title}</span>
      </div>
      <ul className="m-0 p-0 list-none flex flex-col gap-1.5">
        {items.map((item, i) => (
          <li key={i} className="flex items-start gap-[0.55rem] text-[0.83rem] text-slate-300 leading-[1.55] px-3 py-[0.45rem] bg-[var(--theme-bg)] border border-[var(--theme-border)] rounded-[7px]"
              style={{
                '--theme-bg': `${color}06`,
                '--theme-border': `${color}15`,
              } as React.CSSProperties}>
            <span className="flex-shrink-0 mt-[0.15rem]" style={{ color }}>
              <ArrowRight size={11} />
            </span>
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
};

// ─── CallHistoryView ──────────────────────────────────────────────────────────

export const CallHistoryView = () => {
  const navigate = useNavigate();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  
  // Selected state
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [analyses, setAnalyses] = useState<TranscriptAnalysis[]>([]);
  const [loadingAnalyses, setLoadingAnalyses] = useState(false);
  const [rerunning, setRerunning] = useState<Record<string, boolean>>({});
  const [expandedCard, setExpandedCard] = useState<string | null>(null);

  // Fetch projects list
  const fetchProjects = async () => {
    setLoadingProjects(true);
    try {
      const data = await api.get<Project[]>('/projects/');
      setProjects(data);
      if (data.length > 0) {
        setSelectedProject(data[0]);
      }
    } catch (err) {
      console.error('Failed to load projects:', err);
    } finally {
      setLoadingProjects(false);
    }
  };

  useEffect(() => {
    fetchProjects();
  }, []);

  // Fetch analyses whenever active project changes
  const fetchAnalyses = useCallback(async (projId: string) => {
    setLoadingAnalyses(true);
    try {
      const data = await api.get<TranscriptAnalysis[]>(`/call_types/analysis/project/${projId}`);
      setAnalyses(data);
      if (data.length > 0) {
        setExpandedCard(data[0].id);
      } else {
        setExpandedCard(null);
      }
    } catch (err) {
      console.error('Failed to load transcript analyses:', err);
    } finally {
      setLoadingAnalyses(false);
    }
  }, []);

  useEffect(() => {
    if (selectedProject) {
      fetchAnalyses(selectedProject.id);
    } else {
      setAnalyses([]);
      setExpandedCard(null);
    }
  }, [selectedProject, fetchAnalyses]);

  const handleRerun = async (docId: string, projId: string) => {
    setRerunning(prev => ({ ...prev, [docId]: true }));
    try {
      await api.post(`/call_types/analysis/document/${docId}/run?project_id=${projId}`, {});
      await fetchAnalyses(projId);
    } catch (err) {
      console.error('Failed to rerun transcript analysis:', err);
    } finally {
      setRerunning(prev => ({ ...prev, [docId]: false }));
    }
  };

  // Group projects by Client Name
  const clientGroups: Record<string, Project[]> = {};
  projects.forEach(p => {
    const client = p.client_name || 'General Clients';
    if (!clientGroups[client]) {
      clientGroups[client] = [];
    }
    const matchesSearch = p.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          client.toLowerCase().includes(searchTerm.toLowerCase());
    if (matchesSearch) {
      clientGroups[client].push(p);
    }
  });

  const clientNames = Object.keys(clientGroups).filter(name => clientGroups[name].length > 0);

  return (
    <div className="container max-w-[1400px] mx-auto px-4">
      <PageHeader
        title="Call Type History"
        description="Comprehensive coaching history, dynamic audits, and representative scorecards filtered project-wise."
        icon={<Clock />}
      />

      <div className="grid grid-cols-1 xl:grid-cols-[340px_1fr] gap-6 min-h-[calc(100vh-220px)] mb-12">
        
        {/* ─── LEFT COLUMN: Project Selector Sidebar ─── */}
        <div className="glass p-5 flex flex-col h-fit rounded-[14px] border border-white/5">
          {/* Search Box */}
          <div className="relative mb-5">
            <input
              type="text"
              placeholder="Search projects or clients..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-[0.65rem] rounded-lg bg-slate-900/50 border border-white/10 text-white text-[0.85rem] outline-none focus:border-sky-500 transition-colors duration-200"
            />
          </div>

          <span className="text-[0.73rem] font-extrabold text-slate-500 tracking-wider uppercase mb-3 block">
            Client / Projects portfolio
          </span>

          {loadingProjects ? (
            <div className="flex items-center justify-center gap-2 text-slate-600 py-8">
              <Loader2 size={16} className="animate-spin" /> Loading portfolio...
            </div>
          ) : clientNames.length === 0 ? (
            <div className="text-center py-10 px-4 text-slate-600">
              <Briefcase size={24} className="mx-auto mb-2 opacity-20" />
              <div className="text-[0.8rem] font-semibold">No projects matched</div>
            </div>
          ) : (
            <div className="flex flex-col gap-4 max-h-[600px] overflow-y-auto pr-1 custom-scrollbar">
              {clientNames.map(clientName => (
                <div key={clientName}>
                  <div className="flex items-center gap-1.5 mb-1.5 px-1">
                    <Users size={12} className="text-slate-600" />
                    <span className="text-[0.78rem] font-bold text-slate-500 truncate">{clientName}</span>
                  </div>
                  <div className="flex flex-col gap-1 ml-1.5 pl-2">
                    {clientGroups[clientName].map(project => {
                      const isActive = selectedProject?.id === project.id;
                      return (
                        <button
                          key={project.id}
                          onClick={() => setSelectedProject(project)}
                          className={`w-full text-left px-3 py-[0.55rem] rounded-lg cursor-pointer text-[0.82rem] flex items-center justify-between border transition-all duration-200 ${
                            isActive
                              ? 'bg-sky-500/10 border-sky-500/20 text-sky-400 font-semibold'
                              : 'bg-transparent border-transparent text-slate-400 hover:bg-white/5 hover:text-slate-100'
                          }`}
                        >
                          <span className="truncate mr-2">
                            {project.name}
                          </span>
                          <ChevronRight size={14} className={isActive ? 'opacity-100' : 'opacity-20'} />
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ─── RIGHT COLUMN: Coaching Analysis Dashboard ─── */}
        <div className="flex flex-col gap-4">
          
          {!selectedProject ? (
            <div className="glass flex-1 flex flex-col items-center justify-center py-16 px-8 rounded-[14px] border border-white/5 text-center">
              <Brain size={48} className="text-sky-400 opacity-20 mb-5 animate-pulse filter drop-shadow-[0_0_15px_rgba(56,189,248,0.3)]" />
              <h3 className="m-0 mb-2 text-[1.1rem] font-semibold text-slate-200">Select a Project to Audit</h3>
              <p className="text-slate-500 text-[0.85rem] max-w-[380px] m-0 leading-relaxed">
                Browse your client portfolio on the left to inspect AI-generated transcript evaluations, coaching metrics, and representative feedback.
              </p>
            </div>
          ) : loadingAnalyses ? (
            <div className="glass flex-1 flex flex-col items-center justify-center py-16 px-8 rounded-[14px] border border-white/5">
              <Loader2 size={32} className="animate-spin text-primary mb-4" />
              <span className="text-[0.85rem] text-slate-400 font-medium">Fetching coaching records for "{selectedProject.name}"...</span>
            </div>
          ) : analyses.length === 0 ? (
            <div className="glass flex-1 flex flex-col items-center justify-center py-16 px-8 rounded-[14px] border border-white/5 text-center">
              <FileText size={48} className="text-slate-600 opacity-20 mb-5" />
              <h3 className="m-0 mb-2 text-[1.1rem] font-semibold text-slate-200">No Transcripts Analysed</h3>
              <p className="text-slate-400 text-[0.85rem] max-w-[420px] mx-auto mb-6 leading-relaxed">
                There are no dynamic coaching audits on record for <strong>{selectedProject.name}</strong>. Upload client meeting transcripts or notes to start evaluating communication metrics.
              </p>
              <button
                onClick={() => navigate(`/projects/${selectedProject.id}/upload`)}
                className="px-5 py-2.5 bg-sky-400 hover:bg-sky-300 text-slate-950 font-semibold text-[0.82rem] rounded-lg cursor-pointer shadow-[0_4px_14px_rgba(56,189,248,0.4)] transition-all duration-150 hover:scale-[1.02] active:scale-[0.98] border-none"
              >
                Go to Upload Center
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {/* Workspace Header Info */}
              <div className="glass px-5 py-4 flex items-center justify-between bg-slate-800/20 border border-white/5 rounded-xl">
                <div className="flex items-center gap-2.5">
                  <Brain size={18} className="text-sky-400" />
                  <span className="text-[0.9rem] font-bold text-slate-200">
                    {selectedProject.name} <span className="text-slate-500 font-medium">— {analyses.length} Audited Transcript{analyses.length > 1 ? 's' : ''}</span>
                  </span>
                </div>
                <button
                  onClick={() => fetchAnalyses(selectedProject.id)}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 border border-white/5 hover:border-sky-500/30 text-slate-500 hover:text-sky-400 font-medium text-[0.72rem] rounded-[7px] bg-transparent cursor-pointer transition-all duration-150"
                >
                  <RefreshCw size={11} /> Refresh list
                </button>
              </div>

              {/* Loop through each analysis */}
              {analyses.map(analysis => {
                const isExpanded = expandedCard === analysis.id;
                const color = analysis.call_type_color || '#38bdf8';
                
                const res: AnalysisResult = typeof analysis.analysis_result === 'string'
                  ? (() => { try { return JSON.parse(analysis.analysis_result); } catch { return {}; } })()
                  : (analysis.analysis_result || {});

                const hasScores = res.parameter_scores && Object.keys(res.parameter_scores).length > 0;

                return (
                  <div
                    key={analysis.id}
                    className="glass overflow-hidden rounded-xl transition-all duration-200 border bg-slate-900/30"
                    style={{
                      borderColor: isExpanded ? `${color}40` : 'rgba(255,255,255,0.06)',
                      boxShadow: isExpanded ? `0 4px 20px ${color}08` : 'none',
                    }}
                  >
                    {/* Header trigger block */}
                    <div
                      onClick={() => setExpandedCard(isExpanded ? null : analysis.id)}
                      className={`p-5 cursor-pointer flex items-center gap-4 transition-colors duration-200 ${
                        isExpanded ? 'border-b border-white/5 bg-slate-800/15' : 'bg-transparent hover:bg-white/[0.02]'
                      }`}
                    >
                      {/* Left glow pillar */}
                      <div className="w-[4px] h-9 rounded-full flex-shrink-0" style={{
                        backgroundColor: color,
                        boxShadow: `0 0 8px ${color}60`
                      }} />

                      {/* Info & Badges */}
                      <div className="flex-1 min-w-0">
                        <h4 className="m-0 mb-1 text-[0.92rem] text-slate-100 font-semibold truncate">
                          {analysis.document_name}
                        </h4>
                        <div className="flex items-center gap-2 flex-wrap">
                          {analysis.call_type_name && (
                            <span 
                              className="inline-flex items-center gap-[0.35rem] bg-[var(--theme-bg)] border border-[var(--theme-border)] text-[var(--theme-color)] rounded-full px-[0.65rem] py-[0.2rem] text-[0.72rem] font-bold tracking-wider uppercase"
                              style={badgeStyle(color)}
                            >
                              <Phone size={9} /> {analysis.call_type_name}
                            </span>
                          )}
                          <span className="text-[0.72rem] text-slate-500 font-medium">
                            {new Date(analysis.created_at).toLocaleDateString()} at {new Date(analysis.created_at).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                          </span>
                        </div>
                      </div>

                      {/* Overall score */}
                      <div className="flex-shrink-0 font-extrabold text-[1.15rem] rounded-lg px-3 py-1.5 min-w-[58px] text-center border" style={{
                        color: ratingColor(res.overall_rating),
                        backgroundColor: `${ratingColor(res.overall_rating)}12`,
                        borderColor: `${ratingColor(res.overall_rating)}30`,
                      }}>
                        {res.overall_rating || '—'}
                      </div>

                      {/* Rerun tool */}
                      <button
                        onClick={e => {
                          e.stopPropagation();
                          handleRerun(analysis.document_id, analysis.project_id);
                        }}
                        disabled={!!rerunning[analysis.document_id]}
                        title="Re-run AI Analysis"
                        className="flex-shrink-0 flex items-center justify-center p-1.5 border border-white/5 hover:border-[var(--theme-border)] text-slate-500 hover:text-[var(--theme-color)] rounded-lg bg-transparent cursor-pointer transition-all duration-150"
                        style={{
                          '--theme-border': color,
                          '--theme-color': color,
                        } as React.CSSProperties}
                      >
                        {rerunning[analysis.document_id] ? (
                          <Loader2 size={14} className="animate-spin text-primary" />
                        ) : (
                          <RefreshCw size={14} />
                        )}
                      </button>

                      <ChevronRight
                        size={16}
                        className={`text-slate-500 transition-transform duration-200 ${isExpanded ? 'rotate-90' : ''}`}
                      />
                    </div>

                    {/* Detailed Card Body */}
                    {isExpanded && (
                      <div className="p-6 bg-slate-950/30">
                        
                        {res.what_you_did && (
                          <div className="mb-6 px-5 py-4 bg-[var(--theme-bg)] border border-[var(--theme-border)] border-l-4 border-l-[var(--theme-color)] rounded-xl"
                              style={{
                                '--theme-bg': `${color}08`,
                                '--theme-border': `${color}20`,
                                '--theme-color': color,
                              } as React.CSSProperties}>
                            <div className="text-[0.72rem] font-extrabold mb-1.5 tracking-wider uppercase" style={{ color }}>
                              Coaching Summary
                            </div>
                            <p className="text-[0.84rem] text-slate-300 leading-relaxed m-0">{res.what_you_did}</p>
                          </div>
                        )}

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-2">
                          <div>
                            <BulletSection icon={<CheckCircle2 size={13} />} title="Strengths (Pros)" items={res.pros} color="#34d399" />
                          </div>
                          <div>
                            <BulletSection icon={<XCircle size={13} />} title="Weaknesses (Cons)" items={res.cons} color="#f87171" />
                          </div>
                        </div>

                        <BulletSection icon={<AlertTriangle size={13} />} title="Critical Mistakes" items={res.mistakes} color="#fb923c" />
                        <BulletSection icon={<Lightbulb size={13} />} title="Things to Avoid Next Time" items={res.avoid_next_time} color="#facc15" />

                        {res.next_steps && res.next_steps.length > 0 && (
                          <ActionableChecklist items={res.next_steps} />
                        )}

                        {hasScores && (
                          <div className="mt-6 border-t border-white/5 pt-5">
                            <div className="flex items-center gap-[0.45rem] mb-3.5">
                              <BarChart2 size={14} className="text-slate-500" />
                              <span className="text-[0.73rem] font-extrabold text-slate-500 tracking-wider uppercase">
                                Evaluation Metrics
                              </span>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2">
                              {Object.entries(res.parameter_scores!).map(([key, val]) => (
                                <ScoreBar key={key} label={key} value={val} />
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="flex items-center justify-between mt-6 border-t border-white/5 pt-3.5 text-[0.68rem] text-slate-600">
                          <span>Engine: {analysis.model_used || 'OpenAI / Anthropic'}</span>
                          <span>Transcript UUID: {analysis.document_id}</span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
