import React, { useState, useEffect } from 'react';
import { AlertTriangle, CheckCircle2, FileText, Sparkles, Loader2, Info, Check } from 'lucide-react';
import { projectsApi } from '../../api/api';
import type { ImpactAnalysis, ImpactResult } from '../../types/types';

interface ImpactAnalysisPanelProps {
  projectId: string;
  clientId: string;
  onDecisionComplete: (hasAnalysis: boolean, confirmed: boolean) => void;
}

export const ImpactAnalysisPanel: React.FC<ImpactAnalysisPanelProps> = ({
  projectId,
  clientId,
  onDecisionComplete
}) => {
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<ImpactAnalysis | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [availableDocTypes, setAvailableDocTypes] = useState<string[]>([]);
  const [selectedDocTypes, setSelectedDocTypes] = useState<string[]>([]);
  const [fetchingDocTypes, setFetchingDocTypes] = useState(false);

  const fetchAvailableDocTypes = async () => {
    try {
      setFetchingDocTypes(true);
      const types = await projectsApi.getImpactAnalysisDocumentTypes(projectId);
      const docTypesList = types || [];
      setAvailableDocTypes(docTypesList);
      setSelectedDocTypes(docTypesList);
    } catch (err) {
      console.error("Failed to fetch available document types:", err);
    } finally {
      setFetchingDocTypes(false);
    }
  };

  const fetchLatestAnalysis = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await projectsApi.getLatestImpactAnalysis(projectId);
      setAnalysis(data);
      if (data) {
        setConfirmed(data.user_decision === 'confirmed');
        onDecisionComplete(true, data.user_decision === 'confirmed');
      } else {
        setConfirmed(false);
        onDecisionComplete(false, false);
      }
    } catch (err: any) {
      console.error("Failed to fetch latest impact analysis:", err);
      onDecisionComplete(false, false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLatestAnalysis();
    fetchAvailableDocTypes();
  }, [projectId]);

  const triggerAnalysis = async () => {
    if (availableDocTypes.length > 0 && selectedDocTypes.length === 0) {
      setError("Please select at least one document type to analyze.");
      return;
    }
    try {
      setAnalyzing(true);
      setError(null);
      
      // Post request to trigger impact analysis
      const data = await projectsApi.analyzeImpact({
        project_id: projectId,
        client_id: clientId,
        trigger_type: 'transcript',
        selected_document_types: selectedDocTypes.length > 0 ? selectedDocTypes : undefined
      });

      if (data.analysis_id || data.impact_results) {
        await fetchLatestAnalysis();
      } else {
        throw new Error(data.error || "Failed to trigger analysis.");
      }
    } catch (err: any) {
      setError(err.message || "Failed to run impact analysis. Please ensure an Impact Analysis Agent is assigned and configured.");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleDecision = async (decision: 'confirmed' | 'rejected') => {
    if (!analysis) return;
    try {
      setLoading(true);
      const updated = await projectsApi.decideImpactAnalysis(analysis.id, {
        decision
      });
      setAnalysis(updated);
      const isConfirmed = decision === 'confirmed';
      setConfirmed(isConfirmed);
      onDecisionComplete(true, isConfirmed);
    } catch (err: any) {
      setError(err.message || `Failed to register decision: ${decision}`);
    } finally {
      setLoading(false);
    }
  };

  if (loading && !analyzing) {
    return (
      <div className="flex flex-col items-center justify-center p-12 gap-4">
        <Loader2 className="animate-spin text-primary" size={32} />
        <span className="text-[0.9rem] text-slate-500">Checking regeneration impact...</span>
      </div>
    );
  }

  // Case 1: No analysis exists yet
  if (!analysis) {
    return (
      <div className="glass card p-8 rounded-2xl border border-white/[0.06] bg-[var(--surface-light)] text-center">
        <div className="inline-flex p-3 bg-sky-500/10 rounded-full text-sky-400 mb-4">
          <Sparkles size={24} />
        </div>
        <h4 className="m-0 mb-2 font-bold text-slate-50">Regeneration Impact Preview</h4>
        <p className="text-[0.875rem] text-slate-400 max-w-[500px] mx-auto mb-6 leading-relaxed">
          Run an AI impact preview to check what changes will be introduced in your existing BRD, TRD, or Scope of Work documents before regenerating them.
        </p>

        {fetchingDocTypes ? (
          <div className="flex justify-center items-center gap-2 mb-6">
            <Loader2 className="animate-spin text-sky-400" size={16} />
            <span className="text-[0.825rem] text-slate-500">Discovering generated document types...</span>
          </div>
        ) : availableDocTypes.length > 0 ? (
          <div className="max-w-[450px] mx-auto mb-6 p-5 rounded-xl border border-white/[0.04] bg-white/[0.01] text-left">
            <label className="block text-[0.75rem] font-black uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-1.5">
              <FileText size={14} className="text-sky-400" />
              Select Documents to Analyze
            </label>
            <div className="flex flex-col gap-2">
              {availableDocTypes.map((type) => {
                const isChecked = selectedDocTypes.includes(type);
                return (
                  <label 
                    key={type} 
                    className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg border transition-all duration-200 cursor-pointer ${
                      isChecked 
                        ? 'bg-sky-500/5 border-sky-500/20 text-slate-100 shadow-[0_0_12px_rgba(56,189,248,0.02)]' 
                        : 'bg-transparent border-white/[0.04] text-slate-400 hover:bg-white/[0.01]'
                    }`}
                  >
                    <input 
                      type="checkbox" 
                      checked={isChecked}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedDocTypes([...selectedDocTypes, type]);
                        } else {
                          setSelectedDocTypes(selectedDocTypes.filter(t => t !== type));
                        }
                      }}
                      className="rounded border-slate-600 bg-transparent text-sky-500 focus:ring-sky-500/20 w-4 h-4 cursor-pointer"
                    />
                    <span className="text-[0.85rem] font-bold uppercase tracking-wide">{type}</span>
                  </label>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="py-3 px-4 bg-amber-500/5 border border-amber-500/10 rounded-lg text-amber-400 text-[0.85rem] max-w-[500px] mx-auto mb-6 flex gap-2 items-center justify-center">
            <Info size={16} /> No existing generated documents found to compare against.
          </div>
        )}
        
        {error && (
          <div className="py-3 px-4 bg-red-500/10 border border-red-500/20 rounded-lg text-red-400 text-[0.85rem] max-w-[600px] mx-auto mb-6 flex gap-2 items-center justify-center">
            <AlertTriangle size={16} /> {error}
          </div>
        )}

        <button 
          onClick={triggerAnalysis} 
          disabled={analyzing || (availableDocTypes.length > 0 && selectedDocTypes.length === 0)}
          className="btn btn-primary inline-flex items-center gap-2 py-2.5 px-6"
        >
          {analyzing ? (
            <>
              <Loader2 className="animate-spin" size={16} />
              Analyzing Existing Docs...
            </>
          ) : (
            <>
              <Sparkles size={16} />
              Analyze Regeneration Impact
            </>
          )}
        </button>
      </div>
    );
  }

  // Safely parse impact_results if returned as a string from database
  const impactResults: ImpactResult[] = Array.isArray(analysis?.impact_results)
    ? analysis.impact_results
    : typeof analysis?.impact_results === 'string'
      ? (() => {
          try {
            return JSON.parse(analysis.impact_results);
          } catch {
            return [];
          }
        })()
      : [];

  // Determine global severity color
  const severities = impactResults.map(r => r.severity);
  const isHighSeverity = severities.includes('high');
  const isMediumSeverity = severities.includes('medium');
  const severityLabel = isHighSeverity ? 'HIGH' : isMediumSeverity ? 'MEDIUM' : 'LOW';
  
  const severityColors = {
    HIGH: { text: 'text-red-500', bg: 'bg-red-500/10', border: 'border-red-500/25', icon: <AlertTriangle size={20} className="text-red-500" /> },
    MEDIUM: { text: 'text-amber-500', bg: 'bg-amber-500/10', border: 'border-amber-500/25', icon: <AlertTriangle size={20} className="text-amber-500" /> },
    LOW: { text: 'text-sky-400', bg: 'bg-sky-500/10', border: 'border-sky-500/25', icon: <Info size={20} className="text-sky-400" /> }
  }[severityLabel];

  return (
    <div className="flex flex-col gap-6">
      
      {/* Overview Banner */}
      <div className={`flex items-center justify-between py-5 px-6 rounded-2xl border ${severityColors.bg} ${severityColors.border} gap-4 flex-wrap`}>
        <div className="flex items-center gap-3">
          {severityColors.icon}
          <div>
            <div className="font-extrabold text-slate-50 text-base flex items-center gap-2 flex-wrap">
              REGENERATION IMPACT PREVIEW: 
              <span className={`text-[0.75rem] font-black px-2 py-0.5 rounded bg-black/25 border ${severityColors.text} ${severityColors.border}`}>
                {severityLabel} IMPACT
              </span>
            </div>
            <div className="text-[0.85rem] text-slate-400 mt-0.5">
              Comparison completed with {impactResults.length} active document types.
            </div>
          </div>
        </div>

        <button 
          onClick={triggerAnalysis} 
          disabled={analyzing || (availableDocTypes.length > 0 && selectedDocTypes.length === 0)}
          className="btn btn-secondary text-[0.8rem] py-1.5 px-3 h-auto flex items-center gap-1.5"
        >
          {analyzing ? <Loader2 className="animate-spin" size={12} /> : <Sparkles size={12} />}
          Re-Analyze Impact
        </button>
      </div>

      {/* Document Selection Section */}
      {availableDocTypes.length > 0 && (
        <div className="glass card p-5 rounded-2xl border border-white/[0.05] bg-slate-900/10">
          <label className="block text-[0.75rem] font-black uppercase tracking-wider text-slate-400 mb-3.5 flex items-center gap-1.5">
            <FileText size={14} className="text-sky-400" />
            Document Types for Impact Analysis
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {availableDocTypes.map((type) => {
              const isChecked = selectedDocTypes.includes(type);
              return (
                <label 
                  key={type} 
                  className={`flex items-center gap-3 px-4 py-3 rounded-xl border transition-all duration-200 cursor-pointer ${
                    isChecked 
                      ? 'bg-sky-500/5 border-sky-500/20 text-slate-100 shadow-[0_0_15px_rgba(56,189,248,0.03)]' 
                      : 'bg-transparent border-white/[0.04] text-slate-400 hover:bg-white/[0.01]'
                  }`}
                >
                  <input 
                    type="checkbox" 
                    checked={isChecked}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedDocTypes([...selectedDocTypes, type]);
                      } else {
                        setSelectedDocTypes(selectedDocTypes.filter(t => t !== type));
                      }
                    }}
                    className="rounded border-slate-600 bg-transparent text-sky-500 focus:ring-sky-500/20 w-4.5 h-4.5 cursor-pointer"
                  />
                  <span className="text-[0.85rem] font-bold uppercase tracking-wide">{type}</span>
                </label>
              );
            })}
          </div>
        </div>
      )}

      {error && (
        <div className="py-3 px-4 bg-red-500/10 border border-red-500/20 rounded-lg text-red-400 text-[0.85rem] flex gap-2 items-center">
          <AlertTriangle size={16} /> {error}
        </div>
      )}

      {/* Document Impact Cards */}
      <div className="flex flex-col gap-5">
        {impactResults.map((result, idx) => (
          <div key={idx} className="glass card p-6 rounded-2xl border border-white/[0.05] bg-slate-900/25">
            
            {/* Header of doc card */}
            <div className="flex justify-between items-center pb-4 border-b border-white/[0.05] mb-5 flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <FileText size={18} className="text-sky-400" />
                <h5 className="m-0 font-extrabold text-base uppercase text-slate-300">
                  {result.affected_document}
                </h5>
              </div>
              <div className="text-[0.75rem] text-slate-500">
                Analyzed {result.total_sections_analyzed} sections · {result.unchanged_sections_count} unchanged
              </div>
            </div>

            {/* Doc summary */}
            <p className="text-[0.875rem] text-slate-300 leading-relaxed m-0 mb-5 italic bg-white/[0.02] py-3 px-4 rounded-lg border-l-3 border-l-sky-400">
              &ldquo;{result.summary}&rdquo;
            </p>

            {/* Changes list */}
            {result.major_changes.length > 0 ? (
              <div className="flex flex-col gap-4">
                {result.major_changes.map((change, cIdx) => (
                  <div key={cIdx} className="bg-black/15 border border-white/[0.03] rounded-xl p-5 flex flex-col gap-3">
                    
                    {/* Heading / Path & Badge */}
                    <div className="flex justify-between items-center flex-wrap gap-2">
                      <span className="text-[0.8rem] font-bold text-slate-550 bg-sky-500/10 py-1 px-2.5 rounded-md border border-sky-500/15">
                        {change.section}
                      </span>
                      <span className={`text-[0.7rem] font-black px-2 py-0.5 rounded uppercase ${
                        change.impact_level === 'high' 
                          ? 'bg-red-500/15 border border-red-500/30 text-red-400' 
                          : change.impact_level === 'medium' 
                            ? 'bg-amber-500/15 border border-amber-500/30 text-amber-400' 
                            : 'bg-sky-500/15 border border-sky-500/30 text-sky-400'
                      }`}>
                        {change.impact_level} impact
                      </span>
                    </div>

                    {/* Compare Before / After UI */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-1">
                      
                      {/* Before */}
                      <div>
                        <div className="text-[0.7rem] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Current Document Content</div>
                        <div className="text-[0.8rem] text-slate-400 bg-white/[0.01] p-3 rounded-lg border border-dashed border-white/[0.04] min-h-[60px] break-all">
                          {change.current_content_preview || 'No previous content.'}
                        </div>
                      </div>

                      {/* After */}
                      <div>
                        <div className="text-[0.7rem] font-bold text-red-400 uppercase tracking-wider mb-1.5">Predicted Change</div>
                        <div className="text-[0.8rem] text-slate-200 bg-red-500/3 p-3 rounded-lg border border-red-500/10 min-h-[60px]">
                          {change.predicted_change}
                        </div>
                      </div>

                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex items-center gap-2 text-emerald-500 text-[0.85rem] bg-emerald-500/5 py-3 px-4 rounded-lg border border-emerald-500/10">
                <CheckCircle2 size={16} /> No major changes detected in this document type. It is aligned with the new inputs.
              </div>
            )}

          </div>
        ))}
      </div>

      {/* Decision Box */}
      <div className={`glass card p-6 rounded-2xl border mt-4 flex flex-col gap-4 ${
        confirmed 
          ? 'border-emerald-500/25 bg-emerald-500/3' 
          : 'border-white/[0.06] bg-slate-900/35'
      }`}>
        <div className="flex gap-3 items-start">
          <div 
            className={`flex items-center justify-center w-[22px] h-[22px] rounded border-2 cursor-pointer flex-shrink-0 mt-0.5 transition-all duration-200 ${
              confirmed 
                ? 'border-emerald-500 bg-emerald-500' 
                : 'border-slate-600 bg-transparent'
            }`}
            onClick={() => handleDecision(confirmed ? 'rejected' : 'confirmed')}
          >
            {confirmed && <Check size={14} className="text-white" />}
          </div>
          <div>
            <div 
              className={`font-bold text-[0.9rem] cursor-pointer ${
                confirmed ? 'text-emerald-400' : 'text-slate-50'
              }`}
              onClick={() => handleDecision(confirmed ? 'rejected' : 'confirmed')}
            >
              I have reviewed the predicted changes and approve document regeneration.
            </div>
            <div className="text-[0.8rem] text-slate-500 mt-1 leading-normal">
              By confirming, you authorize the pipeline to overwrite the current document versions using the new requirements. This action is audited.
            </div>
          </div>
        </div>

        {confirmed && (
          <div className="flex items-center gap-2 text-emerald-500 text-[0.825rem] border-t border-emerald-500/10 pt-3 mt-1">
            <CheckCircle2 size={14} /> Decision logged: Approved on {new Date(analysis.created_at).toLocaleString()}. You can now safely proceed.
          </div>
        )}
      </div>

    </div>
  );
};
