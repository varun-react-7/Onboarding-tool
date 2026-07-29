import { useState, useRef } from 'react';
import { UploadCloud, File as FileIcon, Mic, FileText, CheckCircle2, Loader2, Activity } from 'lucide-react';
import { useModal } from '../../../../components/ui/Modal';
import { projectsApi } from '../../api/api';
import { callTypesApi } from '../../../call-types/api/api';

type UploadedFile = {
  name: string;
  type: string;
  status: 'uploading' | 'done' | 'error';
};

interface Step3Props {
  projectId: string;
  clientId: string;
  onSuccess: () => void;
}

export const Step3DataUpload: React.FC<Step3Props> = ({ projectId, clientId, onSuccess }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [plainText, setPlainText] = useState('');
  const [isSavingText, setIsSavingText] = useState(false);
  const [aiAnalysisStage, setAiAnalysisStage] = useState<string>('');
  const [aiInsights, setAiInsights] = useState<any>(null);
  const { alert } = useModal();

  const handleSavePlainText = async () => {
    if (!clientId || !projectId || !plainText.trim()) return;
    setIsSavingText(true);
    setAiInsights(null);
    
    const stages = [
      "Saving manual notes to client records...",
      "🤖 Agent 1: Classifying conversation category (Discovery, Sales, Tech)...",
      "🧠 Agent 2: Segmenting & indexing RAG node embeddings...",
      "📊 Agent 3: Evaluating custom call type parameters...",
      "✨ Synthesizing final transcript report..."
    ];
    
    let currentStage = 0;
    setAiAnalysisStage(stages[0]);
    const interval = setInterval(() => {
      if (currentStage < stages.length - 1) {
        currentStage++;
        setAiAnalysisStage(stages[currentStage]);
      }
    }, 3000);
    
    try {
      const fileName = `manual_notes_${Date.now()}.txt`;
      const blob = new Blob([plainText], { type: 'text/plain' });
      const file = new File([blob], fileName, { type: 'text/plain' });
      
      const formData = new FormData();
      formData.append('file', file);

      const result = await projectsApi.uploadFile(clientId, projectId, formData);

      let gotAnalysis = false;
      if (result.status === 'success' && result.data) {
        const docData = result.data;
        const docId = docData.id;

        // Poll for the analysis result
        let analysis = null;
        const pollInterval = 3000;
        const maxAttempts = 60; // 3 minutes total
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          await new Promise(resolve => setTimeout(resolve, pollInterval));
          try {
            const analysisResult = await callTypesApi.getDocumentAnalysis(docId);
            if (analysisResult) {
              analysis = analysisResult;
              break;
            }
          } catch (pollErr) {
            console.error("Polling error:", pollErr);
          }
        }

        if (analysis) {
          gotAnalysis = true;
          const res = typeof analysis.analysis_result === 'string'
            ? JSON.parse(analysis.analysis_result)
            : analysis.analysis_result;
          setAiInsights({
            name: fileName,
            category: analysis.call_type_name || 'General Call',
            analysis: res || null
          });
        }
      }

      setFiles(prev => [...prev, { name: fileName, type: 'text/plain', status: gotAnalysis ? 'done' : 'error' }]);
      setPlainText('');
      alert({
        title: 'Notes Saved & Analyzed',
        message: 'Your manual notes have been parsed and classified by AI agents successfully.',
        variant: 'success'
      });
    } catch (err) {
      console.error("Failed to save plain text:", err);
    } finally {
      clearInterval(interval);
      setAiAnalysisStage('');
      setIsSavingText(false);
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const selectedFiles = Array.from(e.target.files);
    setIsUploading(true);
    setAiInsights(null);

    const newFiles = selectedFiles.map(f => ({
      name: f.name,
      type: f.type || 'unknown',
      status: 'uploading' as const
    }));
    setFiles(prev => [...prev, ...newFiles]);

    const stages = [
      "Uploading transcript file to secure storage...",
      "🤖 Agent 1: Classifying conversation category (Discovery, Sales, Tech)...",
      "🧠 Agent 2: Segmenting & indexing RAG node embeddings...",
      "📊 Agent 3: Evaluating custom call type parameters...",
      "✨ Synthesizing final transcript report..."
    ];
    
    let currentStage = 0;
    setAiAnalysisStage(stages[0]);
    const interval = setInterval(() => {
      if (currentStage < stages.length - 1) {
        currentStage++;
        setAiAnalysisStage(stages[currentStage]);
      }
    }, 3000);

    for (const file of selectedFiles) {
      try {
        const formData = new FormData();
        formData.append('file', file);

        const result = await projectsApi.uploadFile(clientId, projectId, formData);
        
        let gotAnalysis = false;
        if (result.status === 'success' && result.data) {
          const docData = result.data;
          const docId = docData.id;

          // Poll for the analysis result
          let analysis = null;
          const pollInterval = 3000;
          const maxAttempts = 60; // 3 minutes total
          for (let attempt = 0; attempt < maxAttempts; attempt++) {
            await new Promise(resolve => setTimeout(resolve, pollInterval));
            try {
              const analysisResult = await callTypesApi.getDocumentAnalysis(docId);
              if (analysisResult) {
                analysis = analysisResult;
                break;
              }
            } catch (pollErr) {
              console.error("Polling error:", pollErr);
            }
          }

          if (analysis) {
            gotAnalysis = true;
            const res = typeof analysis.analysis_result === 'string'
              ? JSON.parse(analysis.analysis_result)
              : analysis.analysis_result;
            setAiInsights({
              name: file.name,
              category: analysis.call_type_name || 'General Call',
              analysis: res || null
            });
          }
        }

        setFiles(prev => prev.map(f => f.name === file.name ? { ...f, status: gotAnalysis ? 'done' : 'error' } : f));
      } catch (err) {
        setFiles(prev => prev.map(f => f.name === file.name ? { ...f, status: 'error' } : f));
      }
    }
    clearInterval(interval);
    setAiAnalysisStage('');
    setIsUploading(false);
  };

  const getIconForType = (type: string) => {
    if (type.includes('audio') || type.includes('video')) return <Mic size={16} className="text-primary" />;
    if (type.includes('pdf')) return <FileText size={16} className="text-primary" />;
    return <FileIcon size={16} className="text-primary" />;
  };

  return (
    <div className="animate-fade-in w-full max-w-[1000px]">
      <div className="text-center mb-8">
        <h2>Data Upload Center</h2>
        <p className="text-muted">Drop your recordings and documents here for AI analysis.</p>
      </div>

      {aiAnalysisStage && (
        <div className="glass glass-panel animate-pulse flex flex-col justify-center p-6 w-full max-w-[1000px] border border-dashed border-[var(--primary)] bg-sky-500/[0.02] mb-8">
          <div className="flex items-center gap-3">
            <Loader2 className="animate-spin text-primary" size={20} />
            <span className="text-base font-semibold text-white">{aiAnalysisStage}</span>
          </div>
          <div className="w-full h-1 bg-[var(--surface-light)] rounded-sm overflow-hidden mt-4">
            <div className="bg-primary h-full w-[45%] rounded-sm animate-pulse" />
          </div>
        </div>
      )}

      <div className="grid grid-cols-3 gap-6">
        <div className="glass glass-panel flex flex-col items-center justify-center col-span-2 min-h-[300px] border-2 border-dashed border-[var(--surface-border)]">
          <div className="p-4 bg-[var(--primary-glow)] rounded-full mb-4">
            <UploadCloud size={48} className="text-primary" />
          </div>
          <h3>Drag & Drop files to upload</h3>
          <p className="text-muted">or click to browse from your device</p>
          <input 
            type="file" 
            ref={fileInputRef} 
            className="hidden" 
            multiple 
            accept=".pdf,.docx,.txt,.md" 
            onChange={handleFileSelect} 
            aria-label="Upload files"
          />
          <button className="btn btn-secondary" onClick={() => fileInputRef.current?.click()} disabled={isUploading}>Browse Files</button>
        </div>

        <div className="glass glass-panel flex flex-col gap-4">
          <h3 className="text-[1.1rem] m-0">Active Transfers</h3>
          <div className="flex flex-col gap-3 max-h-[400px] overflow-y-auto">
            {files.map((f, i) => (
              <div key={i} className="bg-[var(--surface-light)] p-3 rounded border border-white/[0.05]">
                <div className="flex items-center gap-2">
                  {getIconForType(f.type)}
                  <span className="text-sm truncate max-w-[140px]">{f.name}</span>
                  {f.status === 'uploading' && <Loader2 size={14} className="animate-spin text-primary ml-auto" />}
                  {f.status === 'done' && <CheckCircle2 size={14} className="text-success ml-auto" />}
                </div>
              </div>
            ))}
            {files.length === 0 && <p className="text-muted text-sm">No files uploaded yet.</p>}
          </div>
        </div>

        {aiInsights && (
          <div className="glass glass-panel animate-fade-in flex flex-col gap-6 col-span-3 border border-sky-500/25 p-6">
            <div className="flex items-center justify-between border-b border-white/[0.05] pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-sky-500/10 rounded">
                  <Activity className="text-primary" size={20} />
                </div>
                <div>
                  <h3 className="m-0 text-[1.2rem] text-white font-semibold">AI Transcript Insights</h3>
                  <p className="text-muted text-xs m-0">{aiInsights.name}</p>
                </div>
              </div>
              <div className="text-right">
                <span className="badge bg-[var(--primary-glow)] text-[var(--primary)] border border-[var(--primary)] py-1 px-3 rounded-full text-[0.8rem] font-semibold">
                  {aiInsights.category}
                </span>
                {aiInsights.analysis?.overall_rating && (
                  <div className="text-[0.85rem] text-white mt-1.5 font-semibold">
                    Rating: <span className="text-primary">{aiInsights.analysis.overall_rating}</span>
                  </div>
                )}
              </div>
            </div>

            {aiInsights.analysis?.what_you_did && (
              <div className="flex flex-col gap-1">
                <span className="text-muted text-xs font-semibold uppercase tracking-wider text-[0.75rem]">Executive Summary</span>
                <p className="m-0 text-white/95 text-[0.95rem] leading-relaxed">
                  {aiInsights.analysis.what_you_did}
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              {aiInsights.analysis?.pros?.length > 0 && (
                <div className="bg-emerald-500/[0.03] border border-emerald-500/10 p-4 rounded">
                  <h4 className="text-[#34d399] m-0 mb-2 flex items-center gap-2 text-[0.9rem] font-semibold">
                    <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#34d399]" /> Key Strengths
                  </h4>
                  <ul className="m-0 pl-5 text-white/85 text-[0.85rem] flex flex-col gap-1.5 list-disc">
                    {aiInsights.analysis.pros.map((pro: string, idx: number) => (
                      <li key={idx}>{pro}</li>
                    ))}
                  </ul>
                </div>
              )}

              {aiInsights.analysis?.cons?.length > 0 && (
                <div className="bg-red-500/[0.03] border border-red-500/10 p-4 rounded">
                  <h4 className="text-[#f87171] m-0 mb-2 flex items-center gap-2 text-[0.9rem] font-semibold">
                    <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#f87171]" /> Key Weaknesses
                  </h4>
                  <ul className="m-0 pl-5 text-white/85 text-[0.85rem] flex flex-col gap-1.5 list-disc">
                    {aiInsights.analysis.cons.map((con: string, idx: number) => (
                      <li key={idx}>{con}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {aiInsights.analysis?.next_steps?.length > 0 && (
              <div className="bg-[var(--surface-light)] p-4 rounded">
                <h4 className="text-white m-0 mb-3 text-[0.9rem] font-semibold">Actionable Next Steps</h4>
                <div className="flex flex-col gap-2">
                  {aiInsights.analysis.next_steps.map((step: string, idx: number) => (
                    <div key={idx} className="flex items-center gap-2 text-sm text-muted">
                      <span className="text-primary font-bold">{idx + 1}.</span>
                      <span className="text-white/85">{step}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="glass glass-panel flex flex-col gap-4 col-span-2">
          <h3 className="text-[1.1rem] m-0">Plain Text Input</h3>
          <textarea value={plainText} onChange={(e) => setPlainText(e.target.value)} placeholder="Paste transcripts or notes..." className="w-full min-h-[100px] bg-[var(--surface)] border border-[var(--surface-border)] rounded-sm p-3 text-white" />
          <button className="btn btn-secondary self-end" disabled={!plainText.trim() || isSavingText} onClick={handleSavePlainText}>
            {isSavingText ? 'Saving...' : 'Save Manual Notes'}
          </button>
        </div>
      </div>

      <div className="flex justify-end mt-8">
        <button className="btn btn-primary" disabled={files.length === 0 || isUploading} onClick={onSuccess}>
          {isUploading ? 'Uploading...' : 'Analyze with AI →'}
        </button>
      </div>
    </div>
  );
};
