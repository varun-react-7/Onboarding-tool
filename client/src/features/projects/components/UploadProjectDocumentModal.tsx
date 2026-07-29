import { useState, useRef, useEffect } from 'react';
import { UploadCloud, FileText, CheckCircle2, Loader2, X, Clock } from 'lucide-react';
import { projectsApi } from '../api/api';
import { Dropdown } from '../../../components/ui/Dropdown';
import type { Template } from '../types/types';
import type { Project } from '../types/types';
import { useAuthStore } from '../../../stores/authStore';

interface UploadProjectDocumentModalProps {
  projectId?: string;
  projectName?: string;
  onSuccess: (documentData: any) => void;
  onClose?: () => void;
  isInline?: boolean;
}

// If the WebSocket connection hasn't received a terminal event after this long,
// show the "check back later" state.  Does NOT call onSuccess prematurely.
const WS_TIMEOUT_MS = 310_000; // matches server-side _WS_TIMEOUT (310 s)

// Derive the WebSocket base URL from the HTTP API base URL.
// VITE_API_BASE_URL = "http://localhost:8000/api" — strip the trailing /api
// so we get "ws://localhost:8000" and then append "/api/ws/jobs/{id}" ourselves.
const WS_BASE_URL = (() => {
  const httpBase = (import.meta.env.VITE_API_BASE_URL as string) || '';
  // Remove trailing /api or /api/ suffix added by the env var convention
  const origin = httpBase.replace(/\/api\/?$/, '');
  return origin.replace(/^http/, 'ws');
})();

export const UploadProjectDocumentModal: React.FC<UploadProjectDocumentModalProps> = ({
  projectId: initialProjectId,
  projectName: initialProjectName,
  onSuccess,
  onClose,
  isInline = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const wsTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [templates, setTemplates] = useState<Template[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState(initialProjectId || '');
  const [selectedDocType, setSelectedDocType] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadState, setUploadState] = useState<
    'idle' | 'uploading' | 'generating' | 'done' | 'error' | 'timeout'
  >('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [loadingMeta, setLoadingMeta] = useState(true);

  const uploadStages = [
    'Uploading document to secure storage...',
    'Extracting text content from document...',
    'Segmenting & indexing RAG nodes...',
    'Enqueueing AI generation job...',
  ];
  const generatingStages = [
    'Retrieving project context for generation...',
    'AI agent is writing your document...',
    'Saving generated document to storage...',
    'Indexing generated artifact nodes...',
  ];
  const [stageIndex, setStageIndex] = useState(0);
  const [generatingStageIndex, setGeneratingStageIndex] = useState(0);

  // Clean up WebSocket and timers on unmount
  useEffect(() => {
    return () => {
      _closeWs();
      if (wsTimeoutRef.current) clearTimeout(wsTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    const loadMeta = async () => {
      try {
        const [templatesData, projectsData] = await Promise.all([
          projectsApi.getTemplates(),
          initialProjectId ? Promise.resolve([]) : projectsApi.getProjects(),
        ]);
        setTemplates(templatesData);
        setProjects(projectsData);
        if (templatesData.length > 0) setSelectedDocType(templatesData[0].name);
      } catch (err) {
        console.error('Failed to load upload modal metadata', err);
      } finally {
        setLoadingMeta(false);
      }
    };
    loadMeta();
  }, [initialProjectId]);

  const _closeWs = () => {
    if (wsRef.current) {
      wsRef.current.onmessage = null;
      wsRef.current.onerror = null;
      wsRef.current.onclose = null;
      wsRef.current.close();
      wsRef.current = null;
    }
  };

  const handleFileSelect = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setSelectedFile(files[0]);
    setUploadState('idle');
    setErrorMsg('');
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    handleFileSelect(e.dataTransfer.files);
  };

  /**
   * Opens a WebSocket to /api/ws/jobs/{jobId} and waits for the server to push
   * a terminal event (completed / failed / timeout).
   *
   * Why WebSocket instead of polling?
   *   • Zero unnecessary requests — the server pushes exactly once when done.
   *   • No 4-second latency between job completion and UI update.
   *   • The server's in-process pub/sub bus (job_events.py) is notified by the
   *     same _mark_completed / _mark_failed call that writes to the DB, so the
   *     push is near-instant.
   *   • Ping frames every 15 s keep the connection alive through proxies/load-
   *     balancers without generating any backend DB load.
   *
   * Fallback: if jobId is null (no template → no generation job), onSuccess is
   * called immediately since upload alone is the only expected step.
   */
  const startWsWaitForJob = (
    documentData: any,
    jobId: string | null,
  ) => {
    if (!jobId) {
      // No generation job — upload itself is the whole operation
      setUploadState('done');
      setTimeout(() => onSuccess(documentData), 800);
      return;
    }

    setUploadState('generating');
    setGeneratingStageIndex(0);

    // Rotate generating stage labels every 8 s for UX
    const stageRotator = setInterval(() => {
      setGeneratingStageIndex(prev =>
        prev < generatingStages.length - 1 ? prev + 1 : prev
      );
    }, 8000);

    const cleanup = () => {
      clearInterval(stageRotator);
      if (wsTimeoutRef.current) clearTimeout(wsTimeoutRef.current);
      _closeWs();
    };

    // Get the JWT token for the WebSocket auth query param
    const token = useAuthStore.getState().session?.access_token ?? '';
    const wsUrl = `${WS_BASE_URL}/api/ws/jobs/${jobId}?token=${encodeURIComponent(token)}`;

    let ws: WebSocket;
    try {
      ws = new WebSocket(wsUrl);
      console.debug('[WS] Connecting to:', wsUrl);
    } catch (err) {
      // WebSocket construction failed (bad URL, browser block) — degrade gracefully
      console.error('[WS] Failed to open WebSocket, falling back to timeout state', err);
      cleanup();
      setUploadState('timeout');
      return;
    }

    wsRef.current = ws;

    // Hard client-side deadline — safety net if the server never sends a message
    wsTimeoutRef.current = setTimeout(() => {
      console.warn('[WS] Client-side timeout reached for job', jobId);
      cleanup();
      setUploadState('timeout');
    }, WS_TIMEOUT_MS);

    ws.onopen = () => {
      console.debug('[WS] Connected for job', jobId);
    };

    ws.onmessage = (evt: MessageEvent) => {
      let data: any;
      try {
        data = JSON.parse(evt.data as string);
      } catch {
        return; // malformed frame — ignore
      }

      // Heartbeat ping from server — no action needed, keeps connection alive
      if (data?.type === 'ping') return;

      // Terminal event
      cleanup();

      if (data?.status === 'completed') {
        setUploadState('done');
        setTimeout(() => onSuccess(documentData), 800);
      } else if (data?.status === 'failed') {
        const firstLine = (data.error as string | null)?.split('\n')[0] ?? 'Unknown error';
        setErrorMsg(`Document generation failed: ${firstLine}`);
        setUploadState('error');
      } else if (data?.status === 'timeout') {
        // Server-side timeout — job still running, show informational state
        setUploadState('timeout');
      } else if (data?.status === 'error') {
        setErrorMsg(data.error ?? 'Unexpected server error');
        setUploadState('error');
      }
    };

    ws.onerror = (err) => {
      console.error('[WS] WebSocket error for job', jobId, err);
      // Don't immediately fail — the onclose handler will fire next
    };

    ws.onclose = (evt: CloseEvent) => {
      // 4001 = our auth rejection code
      if (evt.code === 4001) {
        cleanup();
        setErrorMsg('Session expired. Please refresh the page and try again.');
        setUploadState('error');
        return;
      }
      // Unexpected close while still generating → show timeout state
      if (wsRef.current !== null) {
        // wsRef was not cleared by cleanup() → this close was unexpected
        cleanup();
        setUploadState('timeout');
      }
    };
  };

  const handleUpload = async () => {
    if (!selectedFile || !selectedDocType) return;
    const targetProjectId = selectedProjectId || initialProjectId;
    if (!targetProjectId) return;

    setUploadState('uploading');
    setStageIndex(0);
    setErrorMsg('');

    const stageInterval = setInterval(() => {
      setStageIndex(prev => (prev < uploadStages.length - 1 ? prev + 1 : prev));
    }, 2500);

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('document_type', selectedDocType);

      // Response shape: { status: "success", data: { ...doc, generation_job_id: string | null } }
      const response = await projectsApi.uploadProjectDocument(targetProjectId, formData) as any;
      const documentData = response?.data ?? response;
      const jobId: string | null = response?.data?.generation_job_id ?? null;

      clearInterval(stageInterval);

      startWsWaitForJob(documentData, jobId);
    } catch (err: any) {
      clearInterval(stageInterval);
      setUploadState('error');
      setErrorMsg(err?.message || 'Upload failed. Please try again.');
    }
  };

  const projectName =
    initialProjectName || projects.find(p => p.id === selectedProjectId)?.name || '';
  const canUpload =
    !!selectedFile &&
    !!selectedDocType &&
    (!!initialProjectId || !!selectedProjectId) &&
    uploadState === 'idle';

  // 'timeout' is NOT processing — the user should be able to close the modal
  const isProcessing = uploadState === 'uploading' || uploadState === 'generating';

  const modalContent = (
    <div className={`flex flex-col gap-5 ${isInline ? '' : 'p-6'}`}>
      {loadingMeta ? (
        <div className="flex justify-center py-10">
          <Loader2 className="animate-spin text-primary" size={32} />
        </div>
      ) : (
        <>
          {/* Project selector — only shown when no project is pre-selected */}
          {!initialProjectId && (
            <div className="flex flex-col gap-2 text-left">
              <label className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                Select Project
              </label>
              <Dropdown
                value={selectedProjectId}
                onChange={setSelectedProjectId}
                placeholder="— Choose a project —"
                options={projects.map(p => ({
                  value: p.id,
                  label: p.name + (p.client_name ? ` (${p.client_name})` : ''),
                }))}
              />
            </div>
          )}

          {/* Document type selector */}
          <div className="flex flex-col gap-2 text-left">
            <label className="text-xs font-bold text-slate-300 uppercase tracking-wider">
              Document Type
            </label>
            <div className="grid grid-cols-2 gap-2">
              {templates.map(t => (
                <button
                  key={t.id}
                  onClick={() => !isProcessing && setSelectedDocType(t.name)}
                  className={`px-4 py-3 rounded-xl border text-sm font-semibold text-left transition-all outline-none cursor-pointer ${
                    selectedDocType === t.name
                      ? 'bg-primary/15 border-primary/40 text-primary'
                      : 'bg-white/[0.03] border-white/[0.06] text-slate-300 hover:bg-white/[0.06] hover:border-white/[0.12]'
                  } ${isProcessing ? 'pointer-events-none opacity-50' : ''}`}
                >
                  {t.name}
                </button>
              ))}
            </div>
          </div>

          {/* File drop zone */}
          <div
            onDragOver={e => { e.preventDefault(); if (!isProcessing) setIsDragging(true); }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={e => { if (!isProcessing) handleDrop(e); }}
            onClick={() => !isProcessing && fileInputRef.current?.click()}
            className={`flex flex-col items-center justify-center gap-3 p-8 rounded-2xl border-2 border-dashed transition-all ${
              isProcessing
                ? 'border-white/[0.06] bg-white/[0.02] cursor-not-allowed opacity-50'
                : isDragging
                ? 'border-primary/60 bg-primary/5 cursor-pointer'
                : selectedFile
                ? 'border-emerald-500/40 bg-emerald-500/5 cursor-pointer'
                : 'border-white/[0.08] hover:border-white/[0.16] bg-white/[0.02] hover:bg-white/[0.04] cursor-pointer'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              accept=".pdf,.docx,.txt,.md"
              onChange={e => handleFileSelect(e.target.files)}
            />
            {selectedFile ? (
              <>
                <div className="p-3 bg-emerald-500/10 rounded-full">
                  <FileText size={24} className="text-emerald-400" />
                </div>
                <p className="m-0 text-sm font-semibold text-white">{selectedFile.name}</p>
                <p className="m-0 text-xs text-slate-400">
                  {(selectedFile.size / 1024).toFixed(1)} KB
                  {!isProcessing && ' · Click to change'}
                </p>
              </>
            ) : (
              <>
                <div className="p-3 bg-primary/10 rounded-full">
                  <UploadCloud size={24} className="text-primary" />
                </div>
                <p className="m-0 text-sm font-semibold text-white">
                  Drop file here or click to browse
                </p>
                <p className="m-0 text-xs text-slate-500">.pdf · .docx · .txt · .md</p>
              </>
            )}
          </div>

          {/* Phase 1: Upload + indexing (API call in-flight) */}
          {uploadState === 'uploading' && (
            <div className="glass border border-primary/20 rounded-xl p-4">
              <div className="flex items-center gap-3 mb-3">
                <Loader2 className="animate-spin text-primary shrink-0" size={18} />
                <span className="text-sm font-semibold text-white">
                  {uploadStages[stageIndex]}
                </span>
              </div>
              <div className="w-full h-1 bg-white/[0.06] rounded-full overflow-hidden">
                <div
                  className="bg-primary h-full rounded-full transition-all duration-700"
                  style={{ width: `${((stageIndex + 1) / uploadStages.length) * 50}%` }}
                />
              </div>
              <p className="m-0 mt-2 text-xs text-slate-500">
                Step 1 of 2 — Uploading & indexing source document
              </p>
            </div>
          )}

          {/* Phase 2: Background generation (WebSocket — waiting for server push) */}
          {uploadState === 'generating' && (
            <div className="glass border border-violet-500/20 rounded-xl p-4">
              <div className="flex items-center gap-3 mb-3">
                <Loader2 className="animate-spin text-violet-400 shrink-0" size={18} />
                <span className="text-sm font-semibold text-white">
                  {generatingStages[generatingStageIndex]}
                </span>
              </div>
              <div className="w-full h-1 bg-white/[0.06] rounded-full overflow-hidden">
                <div className="bg-gradient-to-r from-primary to-violet-500 h-full rounded-full animate-pulse w-[70%]" />
              </div>
              <p className="m-0 mt-2 text-xs text-slate-500">
                Step 2 of 2 — AI agent generating {selectedDocType} document…
                This usually takes 30–90 seconds.
              </p>
            </div>
          )}

          {/* Timeout: job still running — user can safely close the modal */}
          {uploadState === 'timeout' && (
            <div className="flex items-start gap-3 p-4 bg-amber-500/10 border border-amber-500/20 rounded-xl text-left">
              <Clock size={18} className="text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="m-0 text-sm font-semibold text-amber-300">
                  Generation is still in progress
                </p>
                <p className="m-0 text-xs text-slate-400 mt-0.5">
                  Your {selectedDocType} is taking longer than usual. The job is running in
                  the background — you can safely close this modal and check Project
                  Details in a few minutes.
                </p>
              </div>
            </div>
          )}

          {/* Success */}
          {uploadState === 'done' && (
            <div className="flex items-center gap-3 p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-left">
              <CheckCircle2 size={18} className="text-emerald-400 shrink-0" />
              <div>
                <p className="m-0 text-sm font-semibold text-emerald-300">
                  {selectedDocType} generated and saved successfully!
                </p>
                <p className="m-0 text-xs text-slate-400 mt-0.5">
                  Your document is now available in Project Details and ready for impact analysis.
                </p>
              </div>
            </div>
          )}

          {/* Error */}
          {uploadState === 'error' && (
            <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-xl text-sm text-red-300 text-left">
              {errorMsg}
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-3 justify-end pt-2">
            {!isInline && (
              <button
                onClick={onClose}
                className="btn btn-secondary px-5 py-2.5 text-sm"
                disabled={isProcessing}
              >
                {uploadState === 'timeout' ? 'Close' : 'Cancel'}
              </button>
            )}
            <button
              onClick={handleUpload}
              disabled={!canUpload}
              className="btn btn-primary px-6 py-2.5 text-sm font-bold flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isProcessing ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Processing…
                </>
              ) : (
                <>
                  <UploadCloud size={16} />
                  Upload & Generate
                </>
              )}
            </button>
          </div>
        </>
      )}
    </div>
  );

  if (isInline) {
    return (
      <div className="glass glass-panel w-full max-w-[680px] p-6 animate-fade-in flex flex-col gap-5">
        <h3 className="m-0 text-lg font-black text-white text-left">Upload Project Document</h3>
        {modalContent}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
      <div className="glass rounded-3xl border border-white/[0.08] w-full max-w-lg shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-white/[0.06]">
          <div>
            <h3 className="m-0 text-lg font-black text-white">Upload Project Document</h3>
            {projectName && (
              <p className="m-0 mt-1 text-xs text-slate-400">
                Project: <span className="text-primary font-semibold">{projectName}</span>
              </p>
            )}
          </div>
          <button
            onClick={onClose}
            disabled={isProcessing}
            className="p-2 text-slate-400 hover:text-white bg-white/5 hover:bg-white/10 rounded-xl border border-white/5 transition-all disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <X size={16} />
          </button>
        </div>
        {modalContent}
      </div>
    </div>
  );
};
