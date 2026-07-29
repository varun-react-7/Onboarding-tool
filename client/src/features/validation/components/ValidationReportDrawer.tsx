import { X, AlertTriangle, CheckCircle2, XCircle, ArrowRight, Lightbulb, ZapOff, Link2, TrendingUp, TrendingDown } from 'lucide-react';
import { createPortal } from 'react-dom';
import type { ValidationResult, ValidationIssue } from '../types';

interface Props {
  result: ValidationResult;
  onClose: () => void;
}

const severityConfig = {
  high: {
    label: 'HIGH',
    badgeClass: 'bg-red-500/15 text-red-400 border border-red-500/25',
    containerClass: 'bg-red-500/5 border-red-500/15',
    icon: <XCircle size={14} className="text-red-400 shrink-0" />,
    suggestionClass: 'bg-red-500/5 border-red-500/15',
    suggestionText: 'text-red-300',
  },
  medium: {
    label: 'MEDIUM',
    badgeClass: 'bg-amber-400/15 text-amber-300 border border-amber-400/25',
    containerClass: 'bg-amber-500/5 border-amber-500/15',
    icon: <AlertTriangle size={14} className="text-amber-400 shrink-0" />,
    suggestionClass: 'bg-amber-500/5 border-amber-500/15',
    suggestionText: 'text-amber-300',
  },
  low: {
    label: 'LOW',
    badgeClass: 'bg-sky-400/15 text-sky-300 border border-sky-400/25',
    containerClass: 'bg-sky-500/5 border-sky-500/15',
    icon: <AlertTriangle size={14} className="text-sky-400 shrink-0" />,
    suggestionClass: 'bg-sky-500/5 border-sky-500/15',
    suggestionText: 'text-sky-300',
  },
};

const getScoreGradient = (score: number | null) => {
  if (score === null) return { text: 'text-slate-400', badge: 'bg-slate-700/60 text-slate-300 border-slate-600/40' };
  if (score >= 7) return { text: 'text-emerald-400', badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25' };
  if (score >= 5) return { text: 'text-amber-400', badge: 'bg-amber-400/15 text-amber-300 border-amber-400/25' };
  return { text: 'text-red-400', badge: 'bg-red-500/15 text-red-300 border-red-500/25' };
};

const getDocTypeBadge = (type: string) => {
  const t = type.toUpperCase();
  if (t.includes('BRD')) return 'bg-sky-500/15 text-sky-300 border-sky-500/25';
  if (t.includes('DB') || t.includes('SCHEMA')) return 'bg-violet-500/15 text-violet-300 border-violet-500/25';
  if (t.includes('SOW')) return 'bg-orange-500/15 text-orange-300 border-orange-500/25';
  if (t.includes('TRD') || t.includes('TECH')) return 'bg-teal-500/15 text-teal-300 border-teal-500/25';
  if (t.includes('CONTRACT')) return 'bg-rose-500/15 text-rose-300 border-rose-500/25';
  return 'bg-slate-500/15 text-slate-300 border-slate-500/25';
};

const ScoreMeter = ({ score }: { score: number | null }) => {
  const pct = score !== null ? Math.max(0, Math.round((score / 10) * 100)) : 0;
  const colors = getScoreGradient(score);
  const barColor = score === null ? 'bg-slate-600' : score >= 7 ? 'bg-emerald-500' : score >= 5 ? 'bg-amber-500' : 'bg-red-500';

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-xs text-slate-500 font-semibold">Score</span>
        <span className={`text-2xl font-black tabular-nums ${colors.text}`}>
          {score !== null ? score.toFixed(1) : '—'}
          <span className="text-slate-600 text-sm font-normal">/10</span>
        </span>
      </div>
      <div className="h-2 bg-white/[0.06] rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-700 ${barColor}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
};

const IssueCard = ({ issue }: { issue: ValidationIssue }) => {
  const cfg = severityConfig[issue.severity] ?? severityConfig.medium;
  return (
    <div className={`flex flex-col gap-3 p-4 rounded-xl border ${cfg.containerClass}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2 min-w-0">
          {cfg.icon}
          <span className="text-sm font-bold text-slate-100 leading-snug">{issue.title}</span>
        </div>
        <span className={`text-[0.6rem] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border shrink-0 ${cfg.badgeClass}`}>
          {cfg.label}
        </span>
      </div>

      {issue.section_path && (
        <code className="text-[0.68rem] text-sky-400 bg-sky-400/5 border border-sky-400/10 px-2 py-1 rounded-md font-mono w-fit">
          § {issue.section_path}
        </code>
      )}

      {issue.description && (
        <p className="text-xs text-slate-400 leading-relaxed m-0">{issue.description}</p>
      )}

      {issue.suggestion && (
        <div className={`flex items-start gap-2 p-3 rounded-lg border ${cfg.suggestionClass}`}>
          <ArrowRight size={11} className={`${cfg.suggestionText} shrink-0 mt-0.5`} />
          <p className={`text-xs leading-relaxed m-0 ${cfg.suggestionText}`}>{issue.suggestion}</p>
        </div>
      )}
    </div>
  );
};

export const ValidationReportDrawer = ({ result, onClose }: Props) => {
  const art = result.report?.artifacts?.[result.artifact_type];
  const conflicts = result.report?.cross_document_conflicts ?? [];
  const allIssues = art?.issues ?? [];
  const highMedium = allIssues.filter(i => i.severity === 'high' || i.severity === 'medium');
  const low = allIssues.filter(i => i.severity === 'low');
  const colors = getScoreGradient(result.score);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-[100000]"
        onClick={onClose}
      />

      {/* Modal panel */}
      <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[90vw] max-w-[680px] max-h-[85vh] z-[100001] flex flex-col bg-[#0c1322] border border-white/10 rounded-[2.5rem] shadow-[0_35px_100px_-15px_rgba(0,0,0,0.6)] overflow-hidden animate-fade-in">

        {/* Decorative background glow */}
        <div className="absolute -top-24 -right-24 w-64 h-64 bg-primary/15 blur-[80px] rounded-full pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-64 h-64 bg-primary/5 blur-[80px] rounded-full pointer-events-none" />

        {/* Header */}
        <div className="flex items-start justify-between p-6 border-b border-white/[0.07] shrink-0 bg-white/[0.02] relative z-10">
          <div className="flex flex-col gap-2 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[0.65rem] font-bold text-slate-500 uppercase tracking-widest">
                Validation Report
              </span>
              <span className="text-slate-700">·</span>
              <span className={`text-[0.65rem] font-black uppercase tracking-wider px-2 py-0.5 rounded-md border ${getDocTypeBadge(result.artifact_type)}`}>
                {result.artifact_type}
              </span>
            </div>
            <h2 className="text-base font-black text-slate-100 m-0 leading-tight">
              {result.artifact_type} Audit Report
            </h2>
            {/* Score badge */}
            <span className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full border w-fit ${colors.badge}`}>
              {result.score !== null && result.score >= 7
                ? <TrendingUp size={11} />
                : result.score !== null
                ? <TrendingDown size={11} />
                : null
              }
              {result.score !== null ? `${result.score.toFixed(1)}/10` : 'Unavailable'}
              {result.score !== null && (
                <span className="opacity-70">— {result.is_consistent ? 'Consistent' : 'Needs Review'}</span>
              )}
            </span>
          </div>
          <button
            title="Close"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-200 hover:bg-white/[0.06] transition-colors shrink-0 ml-3"
          >
            <X size={16} />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-5 custom-scrollbar relative z-10">

          {/* Score meter */}
          <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]">
            <ScoreMeter score={result.score} />
          </div>

          {/* Summary */}
          {result.report?.overall_summary && (
            <div className="flex flex-col gap-2 p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]">
              <p className="text-[0.65rem] font-black text-slate-500 uppercase tracking-widest m-0">Summary</p>
              <p className="text-sm text-slate-300 leading-relaxed m-0">{result.report.overall_summary}</p>
            </div>
          )}

          {/* High + Medium issues */}
          {highMedium.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <p className="text-[0.65rem] font-black text-slate-500 uppercase tracking-widest m-0">
                Critical Issues
                <span className="ml-2 text-[0.6rem] text-slate-600 font-bold normal-case tracking-normal">
                  ({highMedium.length})
                </span>
              </p>
              {highMedium.map((issue, i) => <IssueCard key={i} issue={issue} />)}
            </div>
          )}

          {/* Low issues */}
          {low.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <p className="text-[0.65rem] font-black text-slate-500 uppercase tracking-widest m-0">
                Minor Issues
                <span className="ml-2 text-[0.6rem] text-slate-600 font-bold normal-case tracking-normal">
                  ({low.length})
                </span>
              </p>
              {low.map((issue, i) => <IssueCard key={i} issue={issue} />)}
            </div>
          )}

          {/* Strengths */}
          {(art?.strengths ?? []).length > 0 && (
            <div className="flex flex-col gap-2.5">
              <p className="text-[0.65rem] font-black text-slate-500 uppercase tracking-widest m-0">Strengths</p>
              <div className="flex flex-col gap-2">
                {art!.strengths.map((s, i) => (
                  <div key={i} className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-500/5 border border-emerald-500/15">
                    <CheckCircle2 size={13} className="text-emerald-400 shrink-0 mt-0.5" />
                    <p className="text-xs text-slate-300 leading-relaxed m-0">{s}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Gaps */}
          {(art?.gaps ?? []).length > 0 && (
            <div className="flex flex-col gap-2.5">
              <p className="text-[0.65rem] font-black text-slate-500 uppercase tracking-widest m-0">Missing Sections</p>
              <div className="flex flex-col gap-2">
                {art!.gaps.map((g, i) => (
                  <div key={i} className="flex items-start gap-2.5 p-3 rounded-xl bg-red-500/5 border border-red-500/15">
                    <ZapOff size={13} className="text-red-400 shrink-0 mt-0.5" />
                    <p className="text-xs text-slate-300 leading-relaxed m-0">{g}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Cross-document conflicts */}
          {conflicts.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <p className="text-[0.65rem] font-black text-slate-500 uppercase tracking-widest m-0">
                Cross-Document Conflicts
                <span className="ml-2 text-[0.6rem] text-slate-600 font-bold normal-case tracking-normal">
                  ({conflicts.length})
                </span>
              </p>
              <div className="flex flex-col gap-2">
                {conflicts.map((c, i) => {
                  const cfg = severityConfig[c.severity] ?? severityConfig.medium;
                  return (
                    <div
                      key={i}
                      className={`flex flex-col gap-2.5 p-4 rounded-xl border ${cfg.containerClass}`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <Link2 size={12} className="text-slate-400 shrink-0" />
                          <span className="text-xs font-bold text-slate-200">
                            {c.documents.join(' ↔ ')}
                          </span>
                        </div>
                        <span className={`text-[0.6rem] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border ${cfg.badgeClass}`}>
                          {cfg.label}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed m-0">{c.description}</p>
                      {c.affected_paths.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {c.affected_paths.map((p, j) => (
                            <code key={j} className="text-[0.65rem] text-sky-400 bg-sky-400/5 border border-sky-400/10 px-1.5 py-0.5 rounded font-mono">
                              {p}
                            </code>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Fallback: agent feedback */}
          {!art && result.critique && (
            <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]">
              <div className="flex items-center gap-2 mb-2.5">
                <Lightbulb size={13} className="text-amber-400" />
                <p className="text-[0.65rem] font-black text-slate-500 uppercase tracking-widest m-0">Agent Feedback</p>
              </div>
              <p className="text-sm text-slate-300 leading-relaxed m-0 whitespace-pre-wrap">{result.critique}</p>
            </div>
          )}

          {/* Empty state */}
          {allIssues.length === 0 && !result.critique && result.score !== null && (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20">
                <CheckCircle2 size={28} className="text-emerald-400" />
              </div>
              <div>
                <p className="text-slate-200 font-bold text-sm m-0 mb-1">No Issues Found</p>
                <p className="text-slate-500 text-xs m-0">This document passed all validation checks.</p>
              </div>
            </div>
          )}

          {/* Unavailable state */}
          {result.score === null && (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <div className="p-4 rounded-2xl bg-slate-700/40 border border-slate-600/30">
                <XCircle size={28} className="text-slate-500" />
              </div>
              <div>
                <p className="text-slate-300 font-bold text-sm m-0 mb-1">Validation Unavailable</p>
                <p className="text-slate-500 text-xs m-0 leading-relaxed max-w-xs">
                  {result.critique || 'This document could not be validated. Ensure it has been generated and indexed before running the audit.'}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </>,
    document.body
  );
};
