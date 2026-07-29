import React, { useState } from 'react';
import { Brain, ArrowRight, ArrowLeft, Tag, ShieldAlert, FileText, Info } from 'lucide-react';
import { TranscriptAnalysisPanel } from '../../../call-types/components/TranscriptAnalysisPanel';
import { ImpactAnalysisPanel } from './ImpactAnalysisPanel';

interface Step3TranscriptAnalysisProps {
  projectId: string;
  clientId: string;
  documents: any[];
  onNext: () => void;
  onBack: () => void;
}

export const Step3TranscriptAnalysis: React.FC<Step3TranscriptAnalysisProps> = ({
  projectId,
  clientId,
  documents,
  onNext,
  onBack
}) => {
  const [hasImpactAnalysis, setHasImpactAnalysis] = useState(false);
  const [isImpactConfirmed, setIsImpactConfirmed] = useState(false);

  // Documents that were categorised as a recognised call type
  const transcriptDocs = documents.filter(
    d => d.category && d.category !== 'General' && d.category !== 'Error'
  );

  // Manual-notes uploads (always run through analysis too)
  const manualNoteDocs = documents.filter(
    d => d.name && d.name.startsWith('manual_notes_')
  );

  // Any document that has been uploaded (transcripts + manual notes)
  const hasAnyUpload = documents.length > 0;

  const handleDecisionComplete = (hasAnalysis: boolean, confirmed: boolean) => {
    setHasImpactAnalysis(hasAnalysis);
    setIsImpactConfirmed(confirmed);
  };

  const isProceedBlocked = hasImpactAnalysis && !isImpactConfirmed;

  return (
    <div className="animate-fade-in w-full max-w-[1000px] flex flex-col gap-8">
      <div className="text-center mb-4">
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-[rgba(56,189,248,0.1)] border border-[rgba(56,189,248,0.25)] text-[#38bdf8] mb-4">
          <Brain size={28} />
        </div>
        <h2>AI Transcript Coaching &amp; Analysis</h2>
        <p className="text-muted">
          Review the coaching feedback and evaluation parameters detected from your uploaded content.
        </p>
      </div>

      {/* Transcript Analysis Card */}
      <div className="glass glass-panel p-8 rounded-[var(--radius-lg)] bg-[var(--surface-light)] border border-[var(--surface-border)]">
        
        {/* Render badges for categorised call-type transcripts */}
        {transcriptDocs.length > 0 && (
          <div className="flex gap-3 flex-wrap mb-6 border-b border-[rgba(255,255,255,0.05)] pb-5">
            <span className="text-[0.8rem] text-[#64748b] self-center font-semibold">DETECTED CALL TYPES:</span>
            {transcriptDocs.map(doc => (
              <div key={doc.id} 
                className="inline-flex items-center gap-[0.4rem] px-3 py-[0.3rem] rounded-full border"
                style={{
                  background: doc.call_type_color
                    ? `linear-gradient(to right, ${doc.call_type_color}20, ${doc.call_type_color}08)`
                    : 'linear-gradient(to right, rgba(14,165,233,0.15), rgba(14,165,233,0.05))',
                  borderColor: doc.call_type_color ? `${doc.call_type_color}35` : 'rgba(14,165,233,0.25)',
                }}
              >
                <Tag size={11} style={{ color: doc.call_type_color || '#38bdf8' }} />
                <span 
                  className="text-[0.72rem] font-bold tracking-[0.02em] uppercase"
                  style={{ color: doc.call_type_color || '#e0f2fe' }}
                >
                  {doc.name}: {doc.category}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Info badge when only manual notes were uploaded */}
        {transcriptDocs.length === 0 && manualNoteDocs.length > 0 && (
          <div className="flex items-center gap-[0.6rem] p-3 mb-6 bg-[rgba(56,189,248,0.06)] border border-[rgba(56,189,248,0.18)] rounded-[10px] text-[0.83rem] text-[#94a3b8]">
            <FileText size={15} className="text-[#38bdf8] shrink-0" />
            <span>
              Manual notes uploaded — AI has audited and analysed your input.
              The panel below shows the requirement audit result.
            </span>
          </div>
        )}

        {/* Info state when nothing at all was uploaded */}
        {!hasAnyUpload && (
          <div className="flex items-start gap-[0.6rem] p-3 mb-6 bg-[rgba(100,116,139,0.06)] border border-[rgba(100,116,139,0.15)] rounded-[10px] text-[0.83rem] text-[#64748b]">
            <Info size={15} className="shrink-0 mt-[2px]" />
            <span>
              No files uploaded yet. Go back to the Data Upload step to add transcripts or manual notes.
              You can also skip this step and proceed directly to document generation.
            </span>
          </div>
        )}

        {/* Render the full analysis panel — always shown when there are uploads */}
        {hasAnyUpload && (
          <TranscriptAnalysisPanel
            projectId={projectId}
            documents={documents}
          />
        )}
      </div>

      {/* Regeneration Impact Preview Card */}
      <div className="flex flex-col gap-3">
        <h3 className="text-[1.25rem] m-0 font-bold text-[#f8fafc] flex items-center gap-2">
          <ShieldAlert size={18} className="text-[#38bdf8]" /> Document Regeneration Impact
        </h3>
        <p className="text-muted m-0 text-[0.85rem]">
          Compare the analysed requirements against pre-existing project artifacts to preview what would be updated.
        </p>
        <ImpactAnalysisPanel
          projectId={projectId}
          clientId={clientId}
          onDecisionComplete={handleDecisionComplete}
        />
      </div>

      {/* Navigation Buttons */}
      <div className="flex justify-between mt-4 border-t border-[rgba(255,255,255,0.05)] pt-6">
        <button 
          className="btn btn-secondary flex items-center gap-2" 
          onClick={onBack}
        >
          <ArrowLeft size={16} /> Back to Upload
        </button>

        <div className="flex flex-col items-end gap-2">
          <button 
            onClick={onNext}
            disabled={isProceedBlocked}
            className={`btn px-8 flex items-center gap-2 border-0 font-semibold text-[1rem] py-3 rounded-lg transition-all duration-200 ${
              isProceedBlocked 
                ? 'bg-[rgba(74,85,104,0.4)] text-[#64748b] cursor-not-allowed shadow-none' 
                : 'bg-gradient-to-br from-[var(--primary)] to-[#4f46e5] text-white cursor-pointer shadow-[0_4px_14px_rgba(56,189,248,0.2)] hover:opacity-90'
            }`}
          >
            Proceed to Document Generation <ArrowRight size={16} />
          </button>
          
          {isProceedBlocked && (
            <span className="text-[0.78rem] text-[#ef4444] font-semibold flex items-center gap-1">
              <ShieldAlert size={12} /> Please review and approve regeneration impact above to continue.
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
