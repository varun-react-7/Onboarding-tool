import { useState, useEffect, useCallback } from 'react';
import {
  Shield, Loader2, CheckCircle2, AlertTriangle, RefreshCw,
  ChevronLeft, FileSearch, Sparkles, BarChart3, History, Play
} from 'lucide-react';
import { validationApi } from '../../../validation/api/validationApi';
import { ValidationAuditPanel } from '../../../validation/components/ValidationAuditPanel';
import { ValidationReportDrawer } from '../../../validation/components/ValidationReportDrawer';
import type { ValidationResult, ValidationRun } from '../../../validation/types';

interface Step5Props {
  projectId: string;
  projectName: string;
  onBack: () => void;
  onRegenerate: (artifactType: string) => void;
}

type PanelState = 'loading' | 'idle' | 'running' | 'done' | 'error';
// 'loading'  → initial mount fetch (checking for prior results)
// 'idle'     → no prior results found, waiting for user to click Run
// 'running'  → user clicked Run, audit in progress
// 'done'     → results displayed (either cached or freshly run)
// 'error'    → audit failed

const SCORE_THRESHOLD = 6;

const LOADING_STEPS = [
  'Resolving validation agent…',
  'Discovering document types…',
  'Fetching node outlines…',
  'Running cross-document analysis…',
  'Parsing validation report…',
];

export const Step5AIValidation: React.FC<Step5Props> = ({
  projectId,
  projectName,
  onBack,
  onRegenerate,
}) => {
  const [panelState, setPanelState] = useState<PanelState>('loading');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [latestRun, setLatestRun] = useState<ValidationRun | null>(null);
  const [drawerResult, setDrawerResult] = useState<ValidationResult | null>(null);
  const [loadingStep, setLoadingStep] = useState(0);
  // Track whether the displayed result was cached (loaded on open) or freshly run
  const [resultSource, setResultSource] = useState<'cached' | 'fresh' | null>(null);

  // On mount — silently check for existing results. NEVER auto-runs the audit.
  useEffect(() => {
    let cancelled = false;
    const fetchExisting = async () => {
      try {
        const data = await validationApi.getProjectResults(projectId, true);
        if (cancelled) return;
        if (data.runs && data.runs.length > 0) {
          setLatestRun(data.runs[0]);
          setResultSource('cached');
          setPanelState('done');
        } else {
          setPanelState('idle');
        }
      } catch {
        if (!cancelled) setPanelState('idle');
      }
    };
    fetchExisting();
    return () => { cancelled = true; };
  }, [projectId]);

  // Cycle loading step labels for visual feedback during audit
  useEffect(() => {
    if (panelState !== 'running') return;
    setLoadingStep(0);
    const interval = setInterval(() => {
      setLoadingStep(s => (s + 1) % LOADING_STEPS.length);
    }, 3200);
    return () => clearInterval(interval);
  }, [panelState]);

  // Only triggered by user clicking the Run/Re-Run button
  const handleRunAudit = useCallback(async () => {
    setPanelState('running');
    setErrorMsg(null);
    setResultSource(null);
    try {
      const response = await validationApi.runAudit(projectId);
      const jobId = response.job_id;
      if (!jobId) {
        throw new Error('No validation job ID returned from the server.');
      }

      // Poll every 3 seconds for completion
      const pollInterval = 3000;
      const maxAttempts = 400; // 20 minutes limit (1200 seconds / 3)
      let attempt = 0;

      const pollJob = async (): Promise<any> => {
        if (attempt >= maxAttempts) {
          throw new Error('Validation audit timed out in background. Please check again later.');
        }
        attempt++;

        const job = await validationApi.getJobStatus(jobId);
        if (job.status === 'completed') {
          return job.result;
        } else if (job.status === 'failed') {
          throw new Error(job.error || 'The background validation job failed.');
        } else {
          // job.status is 'pending' or 'processing'
          await new Promise(resolve => setTimeout(resolve, pollInterval));
          return pollJob();
        }
      };

      await pollJob();

      const data = await validationApi.getProjectResults(projectId, true);
      if (data.runs && data.runs.length > 0) {
        setLatestRun(data.runs[0]);
        setResultSource('fresh');
        setPanelState('done');
      } else {
        throw new Error('Audit completed but no results returned.');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Validation failed. Please try again.');
      setPanelState('error');
    }
  }, [projectId]);

  const overallRating = latestRun?.overall_rating ?? 0;

  // ── Initial mount check (brief skeleton) ────────────────────────────────
  if (panelState === 'loading') {
    return (
      <div className="flex flex-col items-center justify-center gap-4 w-full max-w-3xl min-h-[340px]">
        <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/[0.06] animate-pulse">
          <Shield size={32} className="text-slate-700" />
        </div>
        <p className="text-xs text-slate-600 m-0">Checking for previous validation results…</p>
      </div>
    );
  }

  // ── Running state (user triggered) ──────────────────────────────────────
  if (panelState === 'running') {
    return (
      <div className="flex flex-col items-center justify-center gap-10 w-full max-w-3xl min-h-[480px]">
        {/* Animated icon */}
        <div className="relative flex items-center justify-center">
          <div className="absolute w-28 h-28 rounded-full border-2 border-primary/20 animate-ping" />
          <div className="absolute w-20 h-20 rounded-full border border-primary/30 animate-pulse" />
          <div className="relative p-5 rounded-2xl bg-primary/10 border border-primary/20">
            <Shield size={40} className="text-primary" />
          </div>
          <Loader2 className="absolute -top-1 -right-1 animate-spin text-primary/60" size={20} />
        </div>

        {/* Title + step */}
        <div className="flex flex-col items-center gap-3 text-center">
          <h2 className="text-xl font-black text-slate-100 m-0">
            Running AI Validation Audit
          </h2>
          <p className="text-slate-500 text-sm m-0 max-w-md leading-relaxed">
            Cross-document consistency check for{' '}
            <span className="text-slate-300 font-semibold">{projectName}</span>
          </p>

          {/* Step pill */}
          <div className="flex items-center gap-2 mt-2 px-4 py-2 rounded-full bg-white/[0.04] border border-white/[0.08]">
            <Sparkles size={12} className="text-primary animate-pulse" />
            <span className="text-xs text-slate-400 font-medium transition-all duration-500">
              {LOADING_STEPS[loadingStep]}
            </span>
          </div>
        </div>

        {/* Step progress dots */}
        <div className="flex items-center gap-2">
          {LOADING_STEPS.map((_, i) => (
            <div
              key={i}
              className={`rounded-full transition-all duration-500 ${
                i === loadingStep
                  ? 'w-6 h-2 bg-primary'
                  : i < loadingStep
                  ? 'w-2 h-2 bg-primary/40'
                  : 'w-2 h-2 bg-white/10'
              }`}
            />
          ))}
        </div>
      </div>
    );
  }

  // ── Main panel (idle / done / error) ────────────────────────────────────
  return (
    <>
      {drawerResult && (
        <ValidationReportDrawer
          result={drawerResult}
          onClose={() => setDrawerResult(null)}
        />
      )}

      <div className="animate-fade-in w-full max-w-4xl flex flex-col gap-5">

        {/* Page header */}
        <div className="flex items-start justify-between flex-wrap gap-4">
          <div>
            <h2 className="text-lg font-black text-slate-100 m-0 mb-1">AI Validation Audit</h2>
            <p className="text-slate-500 text-sm m-0">
              Cross-document consistency check for{' '}
              <span className="text-slate-200 font-semibold">{projectName}</span>
            </p>
          </div>
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-200 transition-colors"
          >
            <ChevronLeft size={15} />
            Back to Documents
          </button>
        </div>

        {/* Error banner */}
        {panelState === 'error' && errorMsg && (
          <div className="flex items-start gap-3 p-4 rounded-xl bg-red-500/10 border border-red-500/20">
            <AlertTriangle size={15} className="text-red-400 shrink-0 mt-0.5" />
            <p className="text-sm text-red-300 m-0 leading-relaxed">{errorMsg}</p>
          </div>
        )}

        {/* Main card */}
        <div className="glass card p-6 flex flex-col gap-6">

          {/* Card header */}
          <div className="flex items-center justify-between flex-wrap gap-4 pb-5 border-b border-white/[0.06]">
            <div className="flex items-center gap-3">
              <div className={`p-2.5 rounded-xl ${
                panelState === 'done'
                  ? 'bg-emerald-500/10 border border-emerald-500/15'
                  : 'bg-primary/10 border border-primary/15'
              }`}>
                {panelState === 'done'
                  ? <CheckCircle2 size={18} className="text-emerald-400" />
                  : <FileSearch size={18} className="text-primary" />
                }
              </div>
              <div>
                <div className="font-black text-slate-100 text-sm">
                  {panelState === 'done' ? 'Audit Complete' : 'Ready to Validate'}
                </div>
                <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                  {panelState === 'done' && latestRun ? (
                    <>
                      {/* Show clearly whether result came from cache or a fresh run */}
                      {resultSource === 'cached' ? (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-700/60 border border-slate-600/40 text-[0.6rem] font-bold text-slate-400 uppercase tracking-wider">
                          <History size={9} />
                          Previous Result
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/20 text-[0.6rem] font-bold text-emerald-400 uppercase tracking-wider">
                          <Play size={9} />
                          Just Run
                        </span>
                      )}
                      <span className="text-slate-600">·</span>
                      <span>{new Date(latestRun.run_at).toLocaleString()}</span>
                    </>
                  ) : (
                    'Start an audit to analyse your documents'
                  )}
                </div>
              </div>
            </div>

            {/* Overall score badge */}
            {panelState === 'done' && (
              <div className={`flex items-center gap-2 px-4 py-2 rounded-xl border ${
                overallRating >= 7
                  ? 'bg-emerald-500/10 border-emerald-500/20'
                  : overallRating >= 5
                  ? 'bg-amber-400/10 border-amber-400/20'
                  : 'bg-red-500/10 border-red-500/20'
              }`}>
                <BarChart3 size={14} className="text-slate-500" />
                <span className="text-xs text-slate-500 font-bold uppercase tracking-wider">Overall</span>
                <span className={`text-xl font-black tabular-nums ${
                  overallRating >= 7 ? 'text-emerald-400'
                  : overallRating >= 5 ? 'text-amber-400'
                  : 'text-red-400'
                }`}>
                  {overallRating.toFixed(1)}
                  <span className="text-slate-600 text-sm font-normal">/10</span>
                </span>
              </div>
            )}
          </div>

          {/* Results panel or idle placeholder */}
          {panelState === 'done' && latestRun ? (
            <ValidationAuditPanel
              results={latestRun.artifacts}
              overallRating={overallRating}
              onViewReport={(r: ValidationResult) => setDrawerResult(r)}
            />
          ) : (
            <div className="flex flex-col items-center gap-4 py-14 text-center">
              <div className="p-5 rounded-2xl bg-white/[0.03] border border-white/[0.06]">
                <Shield size={36} className="text-slate-700" />
              </div>
              <div>
                <p className="text-slate-300 font-bold text-sm m-0 mb-1">No Validation Run Yet</p>
                <p className="text-slate-600 text-xs m-0 leading-relaxed max-w-xs">
                  Click <span className="text-slate-400 font-semibold">Start AI Validation Audit</span> below
                  to begin the cross-document AI analysis. This will not run automatically.
                </p>
              </div>
            </div>
          )}

          {/* Footer CTA */}
          <div className="flex items-center justify-between flex-wrap gap-3 pt-4 border-t border-white/[0.05]">
            <p className="text-xs text-slate-600 m-0 leading-relaxed max-w-sm">
              Validation uses structured node outlines — not raw content — for
              token-efficient cross-document analysis.
              {resultSource === 'cached' && (
                <span className="block mt-1 text-slate-700">
                  Showing a previously saved result. Click Re-Run to get a fresh audit.
                </span>
              )}
            </p>
            <button
              onClick={handleRunAudit}
              className="btn btn-primary flex items-center gap-2 px-5 py-2.5 text-sm font-bold"
            >
              {panelState === 'done'
                ? <><RefreshCw size={15} /> Re-Run Validation Audit</>
                : <><Shield size={15} /> Start AI Validation Audit</>
              }
            </button>
          </div>
        </div>

        {/* Low-score regeneration suggestions */}
        {panelState === 'done' && latestRun && (() => {
          const lowScoreArtifacts = latestRun.artifacts.filter(
            (r: ValidationResult) => r.score !== null && r.score < SCORE_THRESHOLD
          );
          if (lowScoreArtifacts.length === 0) return null;
          return (
            <div className="glass card p-5 border border-amber-500/15 bg-amber-500/[0.03] flex flex-col gap-4">
              <div className="flex items-center gap-2">
                <AlertTriangle size={15} className="text-amber-400" />
                <span className="text-sm font-bold text-amber-300">
                  {lowScoreArtifacts.length} artifact{lowScoreArtifacts.length !== 1 ? 's' : ''} below threshold — consider regenerating
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {lowScoreArtifacts.map((r: ValidationResult) => (
                  <button
                    key={r.id}
                    onClick={() => onRegenerate(r.artifact_type)}
                    className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs font-bold hover:bg-amber-500/20 transition-colors"
                  >
                    <RefreshCw size={11} />
                    Regenerate {r.artifact_type}
                    <span className="text-amber-600 font-normal">
                      ({r.score?.toFixed(1)}/10)
                    </span>
                  </button>
                ))}
              </div>
              <p className="text-xs text-slate-600 m-0 leading-relaxed">
                Regeneration injects validation feedback as context so the AI agent directly addresses flagged issues.
              </p>
            </div>
          );
        })()}
      </div>
    </>
  );
};
