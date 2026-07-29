import { useState, useRef, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { UploadCloud, File as FileIcon, Mic, FileText, CheckCircle2, Loader2, Activity, Briefcase, Users } from 'lucide-react';
import { useModal } from '../../../components/ui/Modal';
import { clientsApi } from '../api/api';
import { UploadProjectDocumentModal } from '../../projects/components/UploadProjectDocumentModal';
import { callTypesApi } from '../../call-types/api/api';

type UploadedFile = {
  name: string;
  type: string;
  status: 'uploading' | 'done' | 'error';
};

export const DataUploadView = () => {
  const navigate = useNavigate();
  const { projectId } = useParams();
  const [clientId, setClientId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [plainText, setPlainText] = useState('');
  const [isSavingText, setIsSavingText] = useState(false);
  const [aiAnalysisStage, setAiAnalysisStage] = useState<string>('');
  const [aiInsights, setAiInsights] = useState<any>(null);
  const { alert } = useModal();

  const [activeTab, setActiveTab] = useState<'new' | 'existing'>('new');

  useEffect(() => {
    const fetchProject = async () => {
      if (!projectId) return;
      try {
        const data = await clientsApi.getProject(projectId);
        setClientId(data.client_id);
      } catch (err) {
        console.error("Failed to fetch project", err);
      }
    };
    fetchProject();
  }, [projectId]);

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

      const result = await clientsApi.uploadFile(clientId, projectId, formData);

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

  const getIconForType = (type: string) => {
    if (type.includes('audio') || type.includes('video')) return <Mic size={16} className="text-primary" />;
    if (type.includes('pdf')) return <FileText size={16} className="text-primary" />;
    if (type.includes('markdown') || type.includes('md')) return <FileText size={16} className="text-primary" />;
    return <FileIcon size={16} className="text-primary" />;
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    
    const selectedFiles = Array.from(e.target.files);
    if (!clientId || !projectId) return;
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

    // Upload each file to the backend
    for (let i = 0; i < selectedFiles.length; i++) {
      const file = selectedFiles[i];
      try {
        const formData = new FormData();
        formData.append('file', file);

        const result = await clientsApi.uploadFile(clientId, projectId, formData);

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

        // Mark this specific file as done
        setFiles(prev => {
          const updated = [...prev];
          const fileIndex = updated.findIndex(f => f.name === file.name && f.status === 'uploading');
          if (fileIndex !== -1) {
            updated[fileIndex] = { ...updated[fileIndex], status: gotAnalysis ? 'done' : 'error' };
          }
          return updated;
        });
      } catch (err) {
        console.error("Failed to upload document metadata:", err);
        setFiles(prev => {
          const updated = [...prev];
          const fileIndex = updated.findIndex(f => f.name === file.name && f.status === 'uploading');
          if (fileIndex !== -1) {
            updated[fileIndex] = { ...updated[fileIndex], status: 'error' };
          }
          return updated;
        });
      }
    }

    clearInterval(interval);
    setAiAnalysisStage('');
    setIsUploading(false);
  };

  return (
    <div className="container animate-fade-in flex flex-col items-center w-full">
      
      <div className="wizard-steps w-full max-w-[1000px]">
        {['CLIENT DETAILS', 'PROJECT DETAILS', 'DATA UPLOAD', 'TRANSCRIPT ANALYSIS', 'GENERATE DOCS', 'AI VALIDATION'].map((label, idx) => (
          <div key={label} className={`wizard-step ${idx + 1 < 3 ? 'active' : idx + 1 === 3 ? 'active' : 'inactive'}`}>
            <div className="wizard-circle">
              {idx + 1 < 3 ? <CheckCircle2 size={24} /> : idx + 1}
            </div>
            <span>{label}</span>
          </div>
        ))}
      </div>

      {/* Glassmorphic Tabs Navigation for Flow Selection */}
      <div className="flex gap-2.5 p-1.5 mb-8 rounded-2xl bg-white/[0.02] border border-white/[0.06] backdrop-blur-md max-w-fit flex-wrap">
        <button
          onClick={() => {
            setActiveTab('new');
          }}
          className={`flex items-center gap-2 px-5 py-3 rounded-xl text-xs font-bold transition-all duration-300 outline-none border-none cursor-pointer select-none ${
            activeTab === 'new'
              ? 'bg-primary text-white shadow-lg shadow-primary/20 scale-[1.02]'
              : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
          }`}
        >
          <Briefcase size={14} />
          New Project
        </button>
        <button
          onClick={() => {
            setActiveTab('existing');
          }}
          className={`flex items-center gap-2 px-5 py-3 rounded-xl text-xs font-bold transition-all duration-300 outline-none border-none cursor-pointer select-none ${
            activeTab === 'existing'
              ? 'bg-primary text-white shadow-lg shadow-primary/20 scale-[1.02]'
              : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
          }`}
        >
          <Users size={14} />
          Existing Project
        </button>
      </div>

      {activeTab === 'new' ? (
        <>
          <div className="w-full max-w-[800px] text-center mb-8">
            <h2>Data Upload Center</h2>
            <p className="text-muted">Drop your recordings and documents here. Our engine will securely process and prepare them for deep analysis.</p>
          </div>

          {aiAnalysisStage && (
            <div className="glass glass-panel animate-pulse flex flex-col justify-center p-6 w-full max-w-[1000px] border border-dashed border-[var(--primary)] bg-[rgba(56,189,248,0.02)] mb-8">
              <div className="flex items-center gap-3">
                <Loader2 className="animate-spin text-primary" size={20} />
                <span className="text-base font-semibold text-white">{aiAnalysisStage}</span>
              </div>
              <div className="w-full h-1 bg-[var(--surface-light)] rounded-[2px] overflow-hidden mt-4">
                <div className="bg-primary h-full w-[45%] rounded-[2px] animate-pulse" />
              </div>
            </div>
          )}

          <div className="grid grid-cols-3 gap-6 w-full max-w-[1000px]">
            
            <div className="glass glass-panel flex flex-col items-center justify-center col-span-2 min-h-[300px] border-2 border-dashed border-[var(--surface-border)]">
              <div className="p-4 bg-[var(--primary-glow)] rounded-full mb-4">
                <UploadCloud size={48} className="text-primary" />
              </div>
              <h3 className="mb-2">Drag & Drop files to upload</h3>
              <p className="text-muted mb-6">or click to browse from your device</p>
              
              <input 
                type="file" 
                ref={fileInputRef} 
                className="hidden" 
                multiple 
                accept=".pdf,.docx,.txt,.md"
                onChange={handleFileSelect} 
              />

              <button 
                className="btn btn-secondary" 
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
              >
                Browse Files
              </button>
              
              <div className="flex gap-4 mt-8 text-[var(--primary)]">
                <div className="flex flex-col items-center gap-2"><Mic size={24} /><span className="text-[0.8rem]">AUDIO</span></div>
                <div className="flex flex-col items-center gap-2"><FileText size={24} /><span className="text-[0.8rem]">PDF</span></div>
                <div className="flex flex-col items-center gap-2"><FileIcon size={24} /><span className="text-[0.8rem]">DOCX</span></div>
              </div>
            </div>

            <div className="glass glass-panel flex flex-col gap-4 row-span-2">
              <h3 className="text-[1.1rem] m-0 flex justify-between">
                Active Transfers <span className="text-primary text-[0.9rem]">{files.length} Files</span>
              </h3>
              
              {files.length === 0 ? (
                <p className="text-muted text-[0.9rem]">No files uploaded yet.</p>
              ) : (
                <div className="flex flex-col gap-3 max-h-[500px] overflow-y-auto">
                  {files.map((f, i) => (
                    <div key={i} className="bg-[var(--surface-light)] p-4 rounded-[var(--radius-sm)] border border-white/5">
                      <div className="flex items-center gap-2 mb-2">
                        {getIconForType(f.type)}
                        <span className="text-[0.9rem] overflow-hidden text-ellipsis whitespace-nowrap">{f.name}</span>
                        {f.status === 'uploading' && <Loader2 size={14} className="animate-spin text-primary ml-auto" />}
                        {f.status === 'done' && <CheckCircle2 size={14} className="text-success ml-auto" />}
                      </div>
                      {f.status === 'uploading' ? (
                        <div className="h-1 bg-[var(--surface)] rounded-[2px] overflow-hidden">
                          <div className="h-full w-[60%] bg-[var(--primary)] animate-pulse"></div>
                        </div>
                      ) : f.status === 'done' ? (
                        <div className="flex items-center gap-2 text-[var(--success)] text-[0.8rem]">
                          Uploaded & Indexed
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 text-[var(--danger)] text-[0.8rem]">
                          Error
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="glass glass-panel flex flex-col gap-4 col-span-2">
              <h3 className="text-[1.1rem] m-0">Plain Text Input</h3>
              <p className="text-muted text-[0.85rem]">Paste meeting transcripts or additional project notes directly.</p>
              <textarea 
                value={plainText}
                onChange={(e) => setPlainText(e.target.value)}
                placeholder="Type or paste your content here..."
                className="w-full min-h-[120px] bg-[var(--surface)] border border-[var(--surface-border)] rounded-[var(--radius-sm)] p-3 text-white text-[0.9rem] resize-y outline-none"
              />
              <button 
                className="btn btn-secondary self-end bg-white/5" 
                disabled={!plainText.trim() || isSavingText}
                onClick={handleSavePlainText}
              >
                {isSavingText ? 'Saving...' : 'Save Manual Notes'}
              </button>
            </div>

            {aiInsights && (
              <div className="glass glass-panel animate-fade-in flex flex-col gap-6 col-span-3 border border-[rgba(56,189,248,0.25)] p-6">
                <div className="flex items-center justify-between border-b pb-4 border-white/5">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-[rgba(56,189,248,0.1)] rounded-[var(--radius-sm)]">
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
                    <p className="m-0 text-white/95 text-[0.95rem] leading-normal">
                      {aiInsights.analysis.what_you_did}
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-4">
                  {aiInsights.analysis?.pros?.length > 0 && (
                    <div className="bg-[rgba(52,211,153,0.03)] border border-[rgba(52,211,153,0.1)] p-4 rounded-[var(--radius-sm)]">
                      <span className="text-success font-semibold text-xs uppercase tracking-wider block mb-2">Strengths</span>
                      <ul className="list-disc list-inside text-sm flex flex-col gap-1 m-0 pl-1 text-white/85">
                        {aiInsights.analysis.pros.map((p: string, i: number) => <li key={i}>{p}</li>)}
                      </ul>
                    </div>
                  )}

                  {aiInsights.analysis?.cons?.length > 0 && (
                    <div className="bg-[rgba(244,63,94,0.03)] border border-[rgba(244,63,94,0.1)] p-4 rounded-[var(--radius-sm)]">
                      <span className="text-danger font-semibold text-xs uppercase tracking-wider block mb-2">Weaknesses</span>
                      <ul className="list-disc list-inside text-sm flex flex-col gap-1 m-0 pl-1 text-white/85">
                        {aiInsights.analysis.cons.map((c: string, i: number) => <li key={i}>{c}</li>)}
                      </ul>
                    </div>
                  )}
                </div>

                {aiInsights.analysis?.next_steps?.length > 0 && (
                  <div className="flex flex-col gap-2 pt-2">
                    <span className="text-muted text-xs font-semibold uppercase tracking-wider text-[0.75rem]">Action Items / Next Steps</span>
                    <div className="flex flex-wrap gap-2">
                      {aiInsights.analysis.next_steps.map((n: string, i: number) => (
                        <span key={i} className="badge bg-[rgba(14,165,233,0.08)] border border-[rgba(14,165,233,0.25)] text-[#38bdf8] py-1.5 px-3 rounded-[var(--radius-sm)] text-[0.85rem]">
                          {n}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="w-full max-w-[1000px] flex justify-end mt-8">
            <button 
              className="btn btn-primary" 
              disabled={files.length === 0 || isUploading}
              onClick={() => navigate(`/projects/${projectId}/generate`, { state: { fromUpload: true } })}
            >
              {isUploading ? 'Uploading...' : 'Analyze with AI →'}
            </button>
          </div>
        </>
      ) : (
        <div className="w-full max-w-[1000px] flex justify-center mt-4">
          <UploadProjectDocumentModal
            isInline={true}
            onSuccess={(docData) => {
              const targetId = docData?.project_id || docData?.projectId || projectId;
              if (targetId) {
                navigate(`/projects/${targetId}/generate`, { state: { fromUpload: true } });
              }
            }}
          />
        </div>
      )}

    </div>
  );
};
