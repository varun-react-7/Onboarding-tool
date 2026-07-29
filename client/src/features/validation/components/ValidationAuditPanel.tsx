import { CheckCircle2, AlertTriangle, XCircle, ChevronRight, TrendingUp } from 'lucide-react';
import type { ValidationResult } from '../types';

interface Props {
  results: ValidationResult[];
  overallRating: number;
  onViewReport: (result: ValidationResult) => void;
}

const getScoreColor = (score: number | null) => {
  if (score === null) return { text: 'text-slate-400', bar: 'bg-slate-600', bg: 'bg-slate-500/10', border: 'border-slate-500/20' };
  if (score >= 7) return { text: 'text-emerald-400', bar: 'bg-emerald-500', bg: 'bg-emerald-500/10', border: 'border-emerald-500/20' };
  if (score >= 5) return { text: 'text-amber-400', bar: 'bg-amber-500', bg: 'bg-amber-500/10', border: 'border-amber-500/20' };
  return { text: 'text-red-400', bar: 'bg-red-500', bg: 'bg-red-500/10', border: 'border-red-500/20' };
};

const StatusIcon = ({ score }: { score: number | null }) => {
  if (score === null) return <XCircle size={13} className="text-slate-500" />;
  if (score >= 7) return <CheckCircle2 size={13} className="text-emerald-400" />;
  if (score >= 5) return <AlertTriangle size={13} className="text-amber-400" />;
  return <XCircle size={13} className="text-red-400" />;
};

const statusLabel = (score: number | null, isConsistent: boolean) => {
  if (score === null) return 'Unavailable';
  if (isConsistent) return 'Consistent';
  return 'Needs Review';
};

const getDocTypeBadgeClass = (type: string) => {
  const t = type.toUpperCase();
  if (t.includes('BRD')) return 'bg-sky-500/15 text-sky-300 border-sky-500/25';
  if (t.includes('DB') || t.includes('SCHEMA')) return 'bg-violet-500/15 text-violet-300 border-violet-500/25';
  if (t.includes('SOW')) return 'bg-orange-500/15 text-orange-300 border-orange-500/25';
  if (t.includes('TRD') || t.includes('TECH')) return 'bg-teal-500/15 text-teal-300 border-teal-500/25';
  if (t.includes('CONTRACT')) return 'bg-rose-500/15 text-rose-300 border-rose-500/25';
  return 'bg-slate-500/15 text-slate-300 border-slate-500/25';
};

export const ValidationAuditPanel = ({ results, overallRating, onViewReport }: Props) => {
  const colors = getScoreColor(overallRating);

  return (
    <div className="flex flex-col gap-4">

      {/* Overall score summary */}
      <div className="flex items-center justify-between p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]">
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-lg ${colors.bg} border ${colors.border}`}>
            <TrendingUp size={16} className={colors.text} />
          </div>
          <div>
            <p className="text-xs text-slate-500 uppercase tracking-widest font-bold m-0">Overall Score</p>
            <p className="text-xs text-slate-400 m-0">{results.length} document{results.length !== 1 ? 's' : ''} analysed</p>
          </div>
        </div>
        <div className="text-right">
          <span className={`text-3xl font-black tabular-nums ${colors.text}`}>
            {overallRating.toFixed(1)}
          </span>
          <span className="text-slate-600 text-base font-normal">/10</span>
        </div>
      </div>

      {/* Per-artifact rows */}
      <div className="flex flex-col gap-2">
        {results.map(result => {
          const pct = result.score !== null ? Math.max(0, Math.round((result.score / 10) * 100)) : 0;
          const c = getScoreColor(result.score);
          return (
            <button
              key={result.id}
              onClick={() => onViewReport(result)}
              className="w-full flex items-center gap-4 p-4 rounded-xl bg-white/[0.03] border border-white/[0.06] hover:bg-white/[0.06] hover:border-white/[0.1] transition-all duration-150 group text-left"
            >
              {/* Doc type badge */}
              <span className={`text-[0.65rem] font-black uppercase tracking-wider px-2 py-1 rounded-md border shrink-0 ${getDocTypeBadgeClass(result.artifact_type)}`}>
                {result.artifact_type}
              </span>

              {/* Score bar */}
              <div className="flex-1 flex flex-col gap-1.5 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <StatusIcon score={result.score} />
                    <span className={`text-xs font-semibold ${c.text}`}>
                      {statusLabel(result.score, result.is_consistent)}
                    </span>
                  </div>
                  <span className={`text-xs font-black tabular-nums ${c.text}`}>
                    {result.score !== null ? `${result.score.toFixed(1)}/10` : '—'}
                  </span>
                </div>
                <div className="h-1.5 bg-white/[0.06] rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-700 ${c.bar}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>

              <ChevronRight
                size={14}
                className="text-slate-600 group-hover:text-slate-300 shrink-0 transition-colors"
              />
            </button>
          );
        })}
      </div>
    </div>
  );
};
