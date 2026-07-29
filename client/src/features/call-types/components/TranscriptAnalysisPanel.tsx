import { useState, useEffect, useCallback } from 'react';
import {
  Brain, RefreshCw, ChevronDown,
  CheckCircle2, XCircle, Lightbulb,
  ArrowRight, Loader2, AlertTriangle, BarChart2
} from 'lucide-react';
import { callTypesApi } from '../api/api';
import type { TranscriptAnalysis, AnalysisResult } from '../types/types';

interface Props {
  projectId: string;
  documents: { id: string; name: string; category?: string; call_type_id?: string }[];
  /** If provided, shows only the analysis for this one document */
  documentId?: string;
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

const pill = (color: string, text: string, i: number) => (
  <span key={i} className="inline-flex items-center gap-[0.35rem] bg-[var(--theme-bg)] border border-[var(--theme-border)] text-[var(--theme-color)] rounded-full px-[0.65rem] py-[0.2rem] text-[0.72rem] font-bold tracking-wider uppercase" style={{
    '--theme-bg': `${color}12`,
    '--theme-border': `${color}30`,
    '--theme-color': color,
  } as React.CSSProperties}>{text}</span>
);

/** Returns a human-friendly display name for a document. */
const friendlyDocName = (rawName: string): string => {
  if (!rawName) return 'Document';
  // manual_notes_1716123456789.txt → Manual Notes
  if (rawName.startsWith('manual_notes_')) return 'Manual Notes / Requirements';
  return rawName;
};

// ─── Section ──────────────────────────────────────────────────────────────────

const Section = ({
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

// ─── AnalysisCard ─────────────────────────────────────────────────────────────

const AnalysisCard = ({
  analysis, docName, onRerun, rerunning,
}: {
  analysis: TranscriptAnalysis;
  docName: string;
  onRerun: () => void;
  rerunning: boolean;
}) => {
  const [expanded, setExpanded] = useState(false);
  
  const res: AnalysisResult = typeof analysis.analysis_result === 'string'
    ? (() => { try { return JSON.parse(analysis.analysis_result); } catch { return {}; } })()
    : (analysis.analysis_result || {});

  const color = analysis.call_type_color || '#38bdf8';
  const hasScores = res.parameter_scores && Object.keys(res.parameter_scores).length > 0;
  const isManualNotes = docName.startsWith('manual_notes_') || docName === 'Manual Notes / Requirements';

  return (
    <div className="bg-slate-900/50 rounded-xl overflow-hidden transition-all duration-200 mb-3 border bg-slate-950/20"
        style={{
          borderColor: expanded ? `${color}35` : 'rgba(255,255,255,0.07)',
        }}>
      {/* ── Header ── */}
      <div
        className={`flex items-center gap-4 px-5 py-4 cursor-pointer ${
          expanded ? 'border-b border-white/5 bg-slate-800/15' : 'bg-transparent hover:bg-white/[0.02]'
        }`}
        onClick={() => setExpanded(e => !e)}
      >
        <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{
          backgroundColor: color,
          boxShadow: `0 0 8px ${color}60`,
        }} />

        <div className="flex-1 min-w-0">
          <div className="font-semibold text-[0.88rem] text-slate-200 mb-1 truncate">
            {isManualNotes ? 'Manual Notes / Requirements' : docName}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {/* Show "Requirement Audit" label for manual notes, call_type_name for transcripts */}
            {analysis.call_type_name
              ? pill(color, analysis.call_type_name, 0)
              : isManualNotes
                ? pill('#a78bfa', 'Requirement Audit', 0)
                : null
            }
            {analysis.model_used && (
              <span className="text-[0.68rem] text-slate-500">{analysis.model_used.split('/').pop()}</span>
            )}
          </div>
        </div>

        <div className="flex-shrink-0 font-extrabold text-[1.1rem] rounded-lg px-2.5 py-1 min-w-[52px] text-center border" style={{
          color: ratingColor(res.overall_rating),
          backgroundColor: `${ratingColor(res.overall_rating)}12`,
          borderColor: `${ratingColor(res.overall_rating)}30`,
        }}>
          {res.overall_rating || '—'}
        </div>

        <button
          className="flex-shrink-0 flex items-center justify-center px-2 py-1.5 border border-white/10 hover:border-[var(--theme-border)] text-slate-500 hover:text-[var(--theme-color)] rounded-md bg-transparent cursor-pointer transition-all duration-150"
          style={{
            '--theme-border': color,
            '--theme-color': color,
          } as React.CSSProperties}
          onClick={e => { e.stopPropagation(); onRerun(); }}
          disabled={rerunning}
          title="Re-run analysis"
        >
          {rerunning ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
        </button>

        <span className={`text-slate-500 flex transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}>
          <ChevronDown size={16} />
        </span>
      </div>

      {/* ── Expanded body ── */}
      {expanded && (
        <div className="px-5.5 py-5 bg-slate-950/20">
          {res.what_you_did && (
            <div className="mb-5 px-4 py-3 bg-[var(--theme-bg)] border border-[var(--theme-border)] border-l-[3px] border-l-[var(--theme-color)] rounded-[9px]"
                style={{
                  '--theme-bg': `${color}08`,
                  '--theme-border': `${color}20`,
                  '--theme-color': color,
                } as React.CSSProperties}>
              <div className="text-[0.72rem] font-extrabold mb-1.5 tracking-wider uppercase" style={{ color }}>
                Summary
              </div>
              <div className="text-[0.84rem] text-slate-300 leading-relaxed">{res.what_you_did}</div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 mb-2">
            <div><Section icon={<CheckCircle2 size={13} />} title="Strengths" items={res.pros} color="#34d399" /></div>
            <div><Section icon={<XCircle size={13} />} title="Weaknesses" items={res.cons} color="#f87171" /></div>
          </div>

          <Section icon={<AlertTriangle size={13} />} title="Mistakes / Gaps" items={res.mistakes} color="#fb923c" />
          <Section icon={<Lightbulb size={13} />} title="Avoid Next Time" items={res.avoid_next_time} color="#facc15" />
          <Section icon={<ArrowRight size={13} />} title="Next Steps" items={res.next_steps} color="#a78bfa" />

          {hasScores && (
            <div className="mt-3">
              <div className="flex items-center gap-[0.45rem] mb-3">
                <BarChart2 size={13} className="text-slate-500" />
                <span className="text-[0.73rem] font-extrabold text-slate-500 tracking-wider uppercase">Parameter Scores</span>
              </div>
              {Object.entries(res.parameter_scores!).map(([key, val]) => (
                <ScoreBar key={key} label={key} value={val} />
              ))}
            </div>
          )}

          <div className="mt-4 text-[0.7rem] text-slate-600 text-right">
            Analysed {new Date(analysis.created_at).toLocaleString()}
          </div>
        </div>
      )}
    </div>
  );
};

// ─── Main Panel ───────────────────────────────────────────────────────────────

export const TranscriptAnalysisPanel: React.FC<Props> = ({ projectId, documents, documentId }) => {
  const [analyses, setAnalyses] = useState<TranscriptAnalysis[]>([]);
  const [loading, setLoading] = useState(true);
  const [rerunning, setRerunning] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  const fetchAnalyses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (documentId) {
        const data = await callTypesApi.getDocumentAnalysis(documentId);
        setAnalyses(data ? [data] : []);
      } else {
        const data = await callTypesApi.getProjectAnalyses(projectId);
        setAnalyses(data);
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [projectId, documentId]);

  useEffect(() => { fetchAnalyses(); }, [fetchAnalyses]);

  const handleRerun = async (docId: string) => {
    setRerunning(r => ({ ...r, [docId]: true }));
    try {
      await callTypesApi.runAnalysis(docId, projectId);
      await fetchAnalyses();
    } catch {
      // non-critical
    } finally {
      setRerunning(r => ({ ...r, [docId]: false }));
    }
  };

  /** Returns a friendly display name, resolving manual_notes filenames cleanly. */
  const docName = (docId: string): string => {
    const doc = documents.find(d => d.id === docId);
    if (!doc) return 'Document';
    return friendlyDocName(doc.name);
  };

  // ── Render states ──────────────────────────────────────────────────────────

  if (loading) return (
    <div className="flex items-center gap-2.5 text-slate-500 py-6 text-[0.85rem] justify-center">
      <Loader2 size={16} className="animate-spin" /> Loading AI analysis...
    </div>
  );

  if (error) return (
    <div className="flex items-center gap-2.5 p-4 bg-red-500/5 border border-red-500/15 rounded-lg text-red-400 text-[0.82rem]">
      <AlertTriangle size={15} /> {error}
    </div>
  );

  if (analyses.length === 0) return (
    <div className="text-center py-8 px-6 border border-dashed border-white/5 rounded-xl text-slate-600">
      <Brain size={28} className="mx-auto mb-3 opacity-25" />
      <div className="text-[0.85rem] font-semibold text-slate-400 mb-1.5">No transcript analysis yet</div>
      <div className="text-[0.76rem] text-slate-500 leading-relaxed max-w-[320px] mx-auto">
        Upload a transcript or manual notes (.txt / .md) and the AI will automatically analyse them.
        <br />If you uploaded content and analysis is missing, click Refresh.
      </div>
      <button
        className="mt-4 px-3 py-1.5 border border-white/10 hover:border-sky-500/30 text-slate-500 hover:text-sky-400 font-semibold text-[0.75rem] rounded-[7px] bg-transparent cursor-pointer transition-all duration-150 inline-flex items-center gap-1.5"
        onClick={fetchAnalyses}
      >
        <RefreshCw size={12} /> Refresh
      </button>
    </div>
  );

  return (
    <div>
      {/* Header row */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Brain size={15} className="text-sky-400" />
          <span className="text-[0.73rem] font-extrabold text-slate-500 tracking-wider uppercase">
            AI Analysis {analyses.length > 1 ? `(${analyses.length})` : ''}
          </span>
        </div>
        <button
          className="flex items-center gap-1 px-2.5 py-1.5 border border-white/5 hover:border-sky-500/30 text-slate-500 hover:text-sky-400 font-semibold text-[0.72rem] rounded-[7px] bg-transparent cursor-pointer transition-all duration-150"
          onClick={fetchAnalyses}
        >
          <RefreshCw size={11} /> Refresh
        </button>
      </div>

      {analyses.map(a => (
        <AnalysisCard
          key={a.id}
          analysis={a}
          docName={docName(a.document_id)}
          onRerun={() => handleRerun(a.document_id)}
          rerunning={!!rerunning[a.document_id]}
        />
      ))}
    </div>
  );
};
