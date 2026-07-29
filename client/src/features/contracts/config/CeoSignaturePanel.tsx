import React, { useState, useEffect } from 'react';
import { PenTool, Upload, Loader2, CheckCircle2, ShieldAlert } from 'lucide-react';
import { api } from '../../../lib/api';
import { useModal } from '../../../components/ui/Modal';

interface CeoSignaturePanelProps {
  ceoName: string;
  generateSignature: () => Promise<string>;
  getSignaturePreview: () => Promise<string | null>;
}

export const CeoSignaturePanel: React.FC<CeoSignaturePanelProps> = ({
  ceoName,
  generateSignature,
  getSignaturePreview,
}) => {
  const [preview, setPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const { alert: showAlert } = useModal();

  const fetchPreview = async () => {
    setLoading(true);
    try {
      const b64 = await getSignaturePreview();
      if (b64) {
        setPreview(`data:image/png;base64,${b64}`);
      } else {
        setPreview(null);
      }
    } catch (err) {
      console.error('Failed to fetch signature preview', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPreview();
  }, [getSignaturePreview]);

  const handleGenerate = async () => {
    if (!ceoName) {
      showAlert({
        title: 'CEO Name Missing',
        message: 'Please fill out and save the CEO Name in the Company Profile first.',
        variant: 'error',
      });
      return;
    }
    setLoading(true);
    try {
      const b64 = await generateSignature();
      setPreview(`data:image/png;base64,${b64}`);
      showAlert({
        title: 'Generated',
        message: 'Signature auto-generated from CEO name successfully.',
        variant: 'success',
      });
    } catch (err: any) {
      showAlert({
        title: 'Error',
        message: err.message || 'Failed to auto-generate signature.',
        variant: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      showAlert({
        title: 'File Too Large',
        message: 'Signature image must be under 2MB.',
        variant: 'error',
      });
      return;
    }

    setUploading(true);
    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await api.post<{ status: string; path: string }>('/contracts/config/signature', formData);
      if (res.status === 'success') {
        showAlert({
          title: 'Uploaded',
          message: 'CEO Signature uploaded and processed successfully.',
          variant: 'success',
        });
        await fetchPreview();
      }
    } catch (err: any) {
      showAlert({
        title: 'Error',
        message: err.message || 'Failed to upload signature.',
        variant: 'error',
      });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="glass card p-7 flex flex-col gap-6 animate-fade-in">
      <div className="flex items-center gap-2.5 pb-4 border-b border-white/[0.06]">
        <div className="p-2 bg-primary/10 rounded-lg text-primary">
          <PenTool size={18} />
        </div>
        <div>
          <div className="font-bold text-sm">CEO Signature</div>
          <div className="text-xs text-slate-500">Auto-generate from CEO name or upload digital signature</div>
        </div>
      </div>

      <div className="flex flex-col items-center justify-center p-4 border border-dashed border-white/10 rounded-2xl bg-white/[0.02] min-h-[160px] relative">
        {loading ? (
          <Loader2 className="animate-spin text-primary" size={32} />
        ) : preview ? (
          <div className="flex flex-col items-center gap-2.5">
            <div className="bg-white/95 p-5 rounded-xl border border-white max-w-[320px] shadow-lg flex items-center justify-center">
              <img
                src={preview}
                alt="CEO Signature"
                className="max-h-[80px] object-contain select-none pointer-events-none"
              />
            </div>
            <div className="flex items-center gap-1 text-[0.7rem] text-emerald-400 font-medium">
              <CheckCircle2 size={13} /> Signature loaded & active
            </div>
          </div>
        ) : (
          <div className="text-center p-6">
            <ShieldAlert size={28} className="text-amber-400/80 mx-auto mb-2" />
            <div className="text-xs text-slate-400 font-semibold mb-1">No Signature Configured</div>
            <p className="text-[0.7rem] text-slate-500 m-0 max-w-[260px]">
              Contracts will default to a blank line unless a signature is uploaded or auto-generated.
            </p>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-white/[0.04]">
        <button
          type="button"
          onClick={handleGenerate}
          disabled={loading || uploading || !ceoName}
          className="btn bg-slate-800/60 border border-white/10 hover:bg-slate-800 text-slate-200 text-xs font-semibold py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
          title={!ceoName ? 'Save the CEO Name in Company Profile first' : ''}
        >
          <PenTool size={15} />
          Auto-Generate Script
        </button>

        <label className="btn bg-primary/10 border border-primary/20 hover:bg-primary/20 text-primary text-xs font-semibold py-3 px-4 rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-all duration-200 text-center select-none">
          {uploading ? (
            <>
              <Loader2 className="animate-spin" size={15} />
              Uploading...
            </>
          ) : (
            <>
              <Upload size={15} />
              Upload Signature Image
            </>
          )}
          <input
            type="file"
            accept="image/png, image/jpeg"
            onChange={handleFileUpload}
            disabled={uploading || loading}
            className="hidden"
          />
        </label>
      </div>
    </div>
  );
};
