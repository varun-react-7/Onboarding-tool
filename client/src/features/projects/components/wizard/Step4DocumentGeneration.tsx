import React, { useState } from 'react';
import { FileText, Settings, Loader2, CheckCircle2, Shield, Download, Tag, Brain, Sparkles, Plus, RefreshCw, Minus, ChevronDown, ChevronUp } from 'lucide-react';
import { TranscriptAnalysisPanel } from '../../../call-types/components/TranscriptAnalysisPanel';

interface ChangeSummary {
  is_first_generation: boolean;
  added: { heading: string; summary: string }[];
  modified: { heading: string; summary: string }[];
  removed: string[];
}

interface Step4Props {
  docTypes: any[];
  docStatuses: Record<string, string>;
  generatedContents: Record<string, string>;
  changeSummaries?: Record<string, ChangeSummary>;
  documents?: any[];
  projectId?: string;
  onGenerate: (name: string, options?: { force_scratch?: boolean }) => void;
  onGenerateAll: () => void;
  onViewDoc: (title: string, content: string) => void;
  onDownload: (name: string) => void;
  onValidate: () => void;
}

export const Step4DocumentGeneration: React.FC<Step4Props> = ({
  docTypes,
  docStatuses,
  generatedContents,
  changeSummaries = {},
  documents = [],
  projectId,
  onGenerate,
  onGenerateAll,
  onViewDoc,
  onDownload,
  onValidate
}) => {
  const allDone = docTypes.length > 0 && Object.values(docStatuses).some(s => s === 'done');
  const generatingAny = Object.values(docStatuses).includes('generating');
  
  const [downloadingDocs, setDownloadingDocs] = useState<Record<string, boolean>>({});
  const [expandedChanges, setExpandedChanges] = useState<Record<string, boolean>>({});;

  const handleDownloadClick = async (name: string) => {
    setDownloadingDocs(prev => ({ ...prev, [name]: true }));
    try {
      await onDownload(name);
    } catch (err) {
      console.error("Failed to download document:", err);
    } finally {
      setDownloadingDocs(prev => ({ ...prev, [name]: false }));
    }
  };

  const toggleChanges = (name: string) => {
    setExpandedChanges(prev => ({ ...prev, [name]: !prev[name] }));
  };


  // Documents that were categorised (have a recognised call type)
  const categorisedDocs = documents.filter(
    d => d.category && d.category !== 'General' && d.category !== 'Error'
  );

  return (
    <div className="animate-fade-in w-full max-w-[1200px]">



      {/* ── Page header ─────────────────────────────────────────────────────── */}
      <div className="flex justify-between items-start mb-8 flex-wrap gap-6">
        <div className="flex-1 min-w-[min(100%,250px)]">
          <div className="flex justify-between items-center mb-2">
            <h2 className="m-0">{allDone ? 'All Artifacts Generated' : 'Generating Artifacts'}</h2>
            {!allDone && docTypes.some(d => docStatuses[d.name] === 'ready') && (
              <button
                onClick={onGenerateAll}
                disabled={generatingAny}
                className={`btn btn-secondary text-[0.8rem] py-2 px-4 flex items-center gap-1.5 border border-[var(--primary)] text-[var(--primary)] transition-opacity duration-200 ${generatingAny ? 'opacity-50' : 'opacity-100'}`}
              >
                <Settings size={14} className={generatingAny ? 'animate-spin' : ''} />
                {generatingAny ? 'Generating...' : 'Generate All'}
              </button>
            )}
          </div>
          <p className="text-muted">Compiling intelligence and generating structured documentation based on the approved architecture.</p>

          {/* Call type badges */}
          {categorisedDocs.length > 0 && (
            <div className="flex gap-3 mt-5 flex-wrap">
              {categorisedDocs.map(doc => (
                <div key={doc.id} 
                  className="animate-fade-in flex items-center gap-2 px-[0.85rem] py-[0.35rem] rounded-full border"
                  style={{
                    background: doc.call_type_color
                      ? `linear-gradient(to right, ${doc.call_type_color}25, ${doc.call_type_color}0a)`
                      : 'linear-gradient(to right, rgba(14,165,233,0.15), rgba(14,165,233,0.05))',
                    borderColor: doc.call_type_color ? `${doc.call_type_color}40` : 'rgba(14,165,233,0.3)',
                    boxShadow: `0 0 15px ${doc.call_type_color ? doc.call_type_color + '18' : 'rgba(14,165,233,0.1)'}`,
                  }}
                >
                  <div 
                    className="rounded-full p-1 flex items-center justify-center"
                    style={{
                      background: `${doc.call_type_color || '#38bdf8'}30`,
                      color: doc.call_type_color || '#38bdf8',
                    }}
                  >
                    <Tag size={12} strokeWidth={2.5} />
                  </div>
                  <span 
                    className="text-[0.75rem] font-bold tracking-[0.03em] uppercase"
                    style={{ color: doc.call_type_color || '#e0f2fe' }}
                  >
                    {doc.category}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Progress ring */}
        <div className={`glass p-4 rounded-[var(--radius-md)] flex items-center gap-4 border transition-all duration-300 ${generatingAny ? 'border-[var(--primary)]/50 bg-[var(--primary)]/5' : 'border-[var(--surface-border)]'}`}>
          <div className={`w-[50px] h-[50px] rounded-full border-3 flex items-center justify-center text-[var(--primary)] font-bold transition-all duration-300 ${generatingAny ? 'border-[var(--primary)] animate-pulse' : 'border-[var(--primary)]'}`}>
            {docTypes.length > 0 ? Math.round((Object.values(docStatuses).filter(s => s === 'done').length / docTypes.length) * 100) : 0}%
          </div>
          <div className="flex-col">
            <span className="text-[0.8rem] text-[#94a3b8] block">OVERALL PROGRESS</span>
            <span className="font-medium">{generatingAny ? 'Compilation in progress...' : allDone ? 'Compilation complete' : 'Ready to generate'}</span>
          </div>
        </div>
      </div>

      {/* ── Main two-column layout ───────────────────────────────────────────── */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_380px] gap-7 items-start">

        {/* ── Left: Document cards ── */}
        <div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4">
            {docTypes.map(doc => {
              const status = docStatuses[doc.name];
              return (
                <div key={doc.id} className={`glass doc-card relative overflow-hidden p-6 rounded-[var(--radius-md)] bg-[var(--surface-light)] flex flex-col gap-4 border ${status === 'done' ? 'border-[var(--primary)]' : 'border-[var(--surface-border)]'}`}>
                  <div className="flex justify-between items-start">
                    <div className="bg-[var(--surface)] p-3 rounded-[var(--radius-md)]">
                      <FileText className="text-primary" size={24} />
                    </div>
                    {status === 'ready' && <span className="text-xs text-muted">Ready</span>}
                    {status === 'generating' && <span className="text-xs text-primary flex items-center gap-1"><Loader2 size={14} className="animate-spin" /> Drafting...</span>}
                    {status === 'done' && <span className="text-xs text-success flex items-center gap-1"><CheckCircle2 size={14} /> Complete</span>}
                  </div>

                  <div>
                    <h3 className="text-lg font-semibold">{doc.name}</h3>
                    <p className="text-sm text-muted line-clamp-2">{doc.description}</p>
                  </div>

                  {/* ── What's New change summary ── */}
                  {status === 'done' && changeSummaries[doc.name] && (() => {
                    const cs: ChangeSummary = changeSummaries[doc.name];
                    const totalChanges = cs.added.length + cs.modified.length + cs.removed.length;
                    if (cs.is_first_generation) return null; // first gen: no diff to show
                    if (totalChanges === 0) return null;
                    const isExpanded = expandedChanges[doc.name];
                    return (
                      <div className="rounded-[10px] border border-[rgba(56,189,248,0.2)] bg-[rgba(56,189,248,0.05)] overflow-hidden">
                        {/* Header pill */}
                        <button
                          onClick={() => toggleChanges(doc.name)}
                          className="w-full flex items-center justify-between gap-2 px-3 py-2 bg-transparent border-0 cursor-pointer"
                        >
                          <div className="flex items-center gap-1.5">
                            <Sparkles size={13} className="text-[#38bdf8]" />
                            <span className="text-[0.7rem] font-bold text-[#38bdf8] uppercase tracking-wide">What's New</span>
                            <span className="text-[0.65rem] bg-[rgba(56,189,248,0.15)] text-[#38bdf8] rounded-full px-1.5 py-0.5 font-bold">{totalChanges}</span>
                          </div>
                          {isExpanded ? <ChevronUp size={13} className="text-[#38bdf8]" /> : <ChevronDown size={13} className="text-[#38bdf8]" />}
                        </button>

                        {isExpanded && (
                          <div className="px-3 pb-3 flex flex-col gap-1.5">
                            {cs.added.map(item => (
                              <div key={item.heading} className="flex items-start gap-2">
                                <span className="mt-0.5 flex-shrink-0 w-4 h-4 rounded-full bg-[rgba(34,197,94,0.15)] flex items-center justify-center">
                                  <Plus size={9} className="text-green-400" />
                                </span>
                                <div className="min-w-0">
                                  <div className="text-[0.7rem] font-semibold text-green-400 truncate">{item.heading}</div>
                                  {item.summary && <div className="text-[0.65rem] text-[#64748b] leading-relaxed line-clamp-2">{item.summary}</div>}
                                </div>
                              </div>
                            ))}
                            {cs.modified.map(item => (
                              <div key={item.heading} className="flex items-start gap-2">
                                <span className="mt-0.5 flex-shrink-0 w-4 h-4 rounded-full bg-[rgba(234,179,8,0.15)] flex items-center justify-center">
                                  <RefreshCw size={9} className="text-yellow-400" />
                                </span>
                                <div className="min-w-0">
                                  <div className="text-[0.7rem] font-semibold text-yellow-400 truncate">{item.heading}</div>
                                  {item.summary && <div className="text-[0.65rem] text-[#64748b] leading-relaxed line-clamp-2">{item.summary}</div>}
                                </div>
                              </div>
                            ))}
                            {cs.removed.map(heading => (
                              <div key={heading} className="flex items-start gap-2">
                                <span className="mt-0.5 flex-shrink-0 w-4 h-4 rounded-full bg-[rgba(239,68,68,0.15)] flex items-center justify-center">
                                  <Minus size={9} className="text-red-400" />
                                </span>
                                <div className="text-[0.7rem] font-semibold text-red-400 truncate">{heading}</div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <div className="mt-auto pt-4">
                    {status === 'ready' && (
                      doc.agent_id ? (
                        <button onClick={() => onGenerate(doc.name)} className="btn btn-primary w-full">Generate with AI</button>
                      ) : (
                        <button disabled className="btn btn-primary w-full opacity-50 cursor-not-allowed">Agent not assigned</button>
                      )
                    )}
                    {status === 'generating' && <div className="text-center p-2 border border-dashed border-slate-700 rounded-md text-primary text-sm">AI is working...</div>}
                    {status === 'done' && (
                      <div className="flex flex-col gap-3">
                        <div className="flex justify-between items-center">
                          <span className="text-xs text-slate-500">v1.0 Ready</span>
                          <div className="flex gap-4">
                            <button
                              onClick={() => onGenerate(doc.name, { force_scratch: true })}
                              className="text-xs text-primary font-medium hover:underline flex items-center gap-1 bg-transparent border-0 p-0 cursor-pointer"
                            >
                              Regenerate
                            </button>
                            <button
                              onClick={() => onViewDoc(doc.name, generatedContents[doc.name])}
                              className="text-xs text-primary font-medium hover:underline bg-transparent border-0 p-0 cursor-pointer"
                            >
                              View Draft →
                            </button>
                          </div>
                        </div>
                        <button 
                          onClick={() => handleDownloadClick(doc.name)} 
                          disabled={downloadingDocs[doc.name]}
                          className="btn btn-primary w-full flex items-center justify-center gap-2"
                        >
                          {downloadingDocs[doc.name] ? (
                            <>Downloading... <Loader2 size={14} className="animate-spin" /></>
                          ) : (
                            <>Download <Download size={14} /></>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* ── Right: AI Suggestions panel ── */}
        {projectId && (
          <div className="bg-[rgba(15,23,42,0.6)] rounded-[14px] border border-[rgba(56,189,248,0.12)] p-5 sticky top-4">
            {/* Panel header */}
            <div className="flex items-center gap-[0.6rem] mb-[1.1rem] pb-[0.875rem] border-b border-[rgba(255,255,255,0.06)]">
              <div className="w-[30px] h-[30px] rounded-lg bg-[rgba(56,189,248,0.1)] border border-[rgba(56,189,248,0.2)] flex items-center justify-center text-[#38bdf8]">
                <Brain size={15} />
              </div>
              <div>
                <div className="font-bold text-[0.85rem] text-[#e2e8f0]">AI Suggestions</div>
                <div className="text-[0.7rem] text-[#475569]">Transcript coaching analysis</div>
              </div>
            </div>

            {/* No transcripts uploaded yet */}
            {categorisedDocs.length === 0 ? (
              <div className="text-center py-7 px-4 text-[#475569]">
                <Brain size={26} className="mx-auto mb-[0.6rem] opacity-20" />
                <div className="text-[0.8rem] text-[#64748b] mb-[0.35rem] font-semibold">No transcripts analysed</div>
                <div className="text-[0.73rem] text-[#334155] leading-[1.6]">
                  Upload a .txt or .md transcript in the Data Upload step to get AI coaching feedback here.
                </div>
              </div>
            ) : (
              <TranscriptAnalysisPanel  
                projectId={projectId}
                documents={documents}
              />
            )}
          </div>
        )}
      </div>

      {/* ── Validation CTA ──────────────────────────────────────────────────── */}
      <div className="flex justify-center mt-16 mb-8">
        <button
          onClick={onValidate}
          className="btn btn-primary px-16 py-5 text-xl gap-4 shadow-xl hover:scale-105 transition-transform bg-gradient-to-br from-[var(--primary)] to-[#4f46e5] border-none"
          disabled={!allDone}
        >
          <Shield className="animate-pulse" size={24} /> Start AI Validation Audit →
        </button>
      </div>
    </div>
  );
};
