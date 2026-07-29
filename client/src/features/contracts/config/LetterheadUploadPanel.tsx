import React, { useState, useEffect, useRef } from 'react';
import { Upload, Paperclip, Trash2, FileText, Loader2, CheckCircle2, Info } from 'lucide-react';
import { useModal } from '../../../components/ui/Modal';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '';

const getToken = (): string => {
  try {
    const raw = localStorage.getItem('onboarding_session');
    return raw ? JSON.parse(raw)?.access_token ?? '' : '';
  } catch {
    return '';
  }
};

export const LetterheadUploadPanel: React.FC = () => {
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [letterheadInfo, setLetterheadInfo] = useState<{ filename: string; size_bytes: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const { alert: showAlert } = useModal();

  const fetchStatus = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/contracts/config/letterhead-status`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (res.ok) {
        const data = await res.json();
        setLetterheadInfo(data.letterhead ?? null);
      }
    } catch (err) {
      console.error('Failed to fetch letterhead status', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchStatus(); }, []);

  const isValidFile = (file: File) => {
    const name = file.name.toLowerCase();
    return name.endsWith('.pdf') || name.endsWith('.docx');
  };

  const uploadFile = async (file: File) => {
    if (!isValidFile(file)) {
      showAlert({ title: 'Invalid File', message: 'Letterhead must be a PDF (.pdf) or Word document (.docx).', variant: 'error' });
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      showAlert({ title: 'File Too Large', message: 'Letterhead file must be under 20 MB.', variant: 'error' });
      return;
    }

    setUploading(true);
    const formData = new FormData();
    formData.append('letterhead', file, file.name);

    try {
      const res = await fetch(`${API_BASE_URL}/contracts/config/letterhead`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${getToken()}` },
        body: formData,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail ?? `Upload failed (${res.status})`);
      }
      showAlert({ title: 'Success', message: 'Letterhead saved. It will be used as the background on every generated contract.', variant: 'success' });
      await fetchStatus();
    } catch (err: any) {
      showAlert({ title: 'Error', message: err.message || 'Failed to upload letterhead.', variant: 'error' });
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleRemove = async () => {
    setRemoving(true);
    try {
      const res = await fetch(`${API_BASE_URL}/contracts/config/letterhead`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (!res.ok) throw new Error('Failed to remove letterhead');
      setLetterheadInfo(null);
      showAlert({ title: 'Removed', message: 'Letterhead removed. Contracts will use standard layout going forward.', variant: 'success' });
    } catch (err: any) {
      showAlert({ title: 'Error', message: err.message, variant: 'error' });
    } finally {
      setRemoving(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) uploadFile(file);
  };

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="glass card p-7 flex flex-col gap-6 animate-fade-in">
      {/* Header */}
      <div className="flex items-center gap-2.5 pb-4 border-b border-white/[0.06]">
        <div className="p-2 bg-violet-500/10 rounded-lg text-violet-400">
          <Paperclip size={18} />
        </div>
        <div>
          <div className="font-bold text-sm">Company Letterhead</div>
          <div className="text-xs text-slate-500">Upload once — applied as background on every generated contract</div>
        </div>
      </div>

      {/* Info banner */}
      <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-violet-500/[0.06] border border-violet-500/15">
        <Info size={13} className="text-violet-400 shrink-0 mt-0.5" />
        <p className="text-[11px] text-slate-400 leading-relaxed m-0">
          The first page of your letterhead (PDF or DOCX) will be rendered as a full-page background behind
          all contract content. No need to re-upload for each contract — this setting applies globally.
        </p>
      </div>

      {/* Current state */}
      <div className="flex flex-col items-center justify-center min-h-[140px] p-4 border border-dashed border-white/10 rounded-2xl bg-white/[0.02] relative">
        {loading ? (
          <Loader2 className="animate-spin text-violet-400" size={26} />
        ) : letterheadInfo ? (
          /* ── Active letterhead chip ── */
          <div className="flex flex-col items-center gap-3 w-full">
            <div className="flex items-center gap-3 p-3.5 rounded-xl bg-violet-500/[0.08] border border-violet-500/20 w-full">
              <div className="w-10 h-10 rounded-lg bg-violet-500/15 border border-violet-500/20 flex items-center justify-center shrink-0">
                <FileText size={18} className="text-violet-400" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-[13px] font-semibold text-violet-200 truncate">{letterheadInfo.filename}</div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  {formatSize(letterheadInfo.size_bytes)}
                  <span className="mx-1.5 text-slate-700">·</span>
                  <span className="text-emerald-400 font-semibold">Active on all contracts</span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1 text-[0.7rem] text-emerald-400 font-medium">
              <CheckCircle2 size={13} /> Letterhead configured & active
            </div>
          </div>
        ) : (
          /* ── Empty state ── */
          <div className="text-center p-4">
            <Paperclip size={28} className="text-slate-600 mx-auto mb-2" />
            <div className="text-xs text-slate-400 font-semibold mb-1">No Letterhead Configured</div>
            <p className="text-[0.7rem] text-slate-500 m-0 max-w-[260px]">
              Contracts will use standard layout. Upload a PDF or DOCX to use your company letterhead as the page background.
            </p>
          </div>
        )}
      </div>

      {/* Drop zone (shown when no letterhead or to replace) */}
      {!loading && (
        <div
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          onClick={() => !uploading && inputRef.current?.click()}
          className={`flex flex-col items-center justify-center gap-2 py-5 rounded-xl border-2 border-dashed cursor-pointer transition-all duration-200 ${
            dragOver
              ? 'border-violet-500/60 bg-violet-500/[0.08]'
              : 'border-white/[0.07] hover:border-violet-500/30 hover:bg-violet-500/[0.03]'
          } ${uploading ? 'pointer-events-none opacity-50' : ''}`}
        >
          <Upload size={16} className={dragOver ? 'text-violet-300' : 'text-slate-500'} />
          <div className="text-[11px] font-semibold text-slate-300">
            {dragOver ? 'Drop to upload' : letterheadInfo ? 'Drop or click to replace letterhead' : 'Drop or click to upload letterhead'}
          </div>
          <div className="text-[10px] text-slate-600">PDF or DOCX · Max 20 MB</div>
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadFile(f); }}
      />

      {/* Actions */}
      <div className="flex gap-3 pt-2 border-t border-white/[0.04]">
        <label className="flex-1 btn bg-violet-500/10 border border-violet-500/20 hover:bg-violet-500/20 text-violet-300 text-xs font-semibold py-3 px-4 rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-all duration-200 select-none">
          {uploading ? (
            <><Loader2 className="animate-spin" size={15} /> Uploading...</>
          ) : (
            <><Upload size={15} /> {letterheadInfo ? 'Replace Letterhead' : 'Upload Letterhead'}</>
          )}
          <input
            type="file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            className="hidden"
            disabled={uploading}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadFile(f); }}
          />
        </label>

        {letterheadInfo && (
          <button
            onClick={handleRemove}
            disabled={removing || uploading}
            className="btn bg-rose-500/10 border border-rose-500/20 hover:bg-rose-500/20 text-rose-400 text-xs font-semibold py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition-all duration-200 disabled:opacity-40"
          >
            {removing ? <Loader2 className="animate-spin" size={15} /> : <Trash2 size={15} />}
            Remove
          </button>
        )}
      </div>
    </div>
  );
};
