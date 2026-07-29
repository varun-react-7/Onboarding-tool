import React, { useState, useEffect } from 'react';
import { Upload, Image, Loader2, CheckCircle2 } from 'lucide-react';
import { api } from '../../../lib/api';
import { useModal } from '../../../components/ui/Modal';

interface LogoUploadPanelProps {
  getLogoPreview: (bustCache?: boolean) => Promise<string | null>;
}

export const LogoUploadPanel: React.FC<LogoUploadPanelProps> = ({ getLogoPreview }) => {
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const { alert: showAlert } = useModal();

  const fetchPreview = async (bustCache = false) => {
    try {
      const b64 = await getLogoPreview(bustCache);
      if (b64) {
        setLogoPreview(`data:image/png;base64,${b64}`);
      } else {
        setLogoPreview(null);
      }
    } catch (err) {
      console.error('Failed to fetch logo preview', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPreview(false);
  }, [getLogoPreview]);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      showAlert({
        title: 'File Too Large',
        message: 'Company logo must be under 2MB.',
        variant: 'error',
      });
      return;
    }

    setUploading(true);
    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await api.post<{ status: string; path: string }>('/contracts/config/logo', formData);
      if (res.status === 'success') {
        showAlert({
          title: 'Success',
          message: 'Company logo uploaded successfully and will be used on all generated contracts.',
          variant: 'success',
        });
        await fetchPreview(true);
      }
    } catch (err: any) {
      showAlert({
        title: 'Error',
        message: err.message || 'Failed to upload company logo.',
        variant: 'error',
      });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="glass card p-7 flex flex-col gap-6 animate-fade-in h-full box-border">
      <div className="flex items-center gap-2.5 pb-4 border-b border-white/[0.06]">
        <div className="p-2 bg-primary/10 rounded-lg text-primary">
          <Image size={18} />
        </div>
        <div>
          <div className="font-bold text-sm">Company Logo</div>
          <div className="text-xs text-slate-500">Corporate branding embedded in contract headers</div>
        </div>
      </div>

      <div className="flex flex-col items-center justify-center p-4 border border-dashed border-white/10 rounded-2xl bg-white/[0.02] min-h-[160px] relative flex-1">
        {loading ? (
          <Loader2 className="animate-spin text-primary" size={24} />
        ) : logoPreview ? (
          <div className="flex flex-col items-center gap-2.5">
            <div className="bg-white/95 p-4 rounded-xl border border-white max-w-[200px] max-h-[120px] shadow-lg flex items-center justify-center">
              <img
                src={logoPreview}
                alt="Company Logo Preview"
                className="max-h-[80px] max-w-full object-contain select-none pointer-events-none"
              />
            </div>
            <div className="flex items-center gap-1 text-[0.7rem] text-emerald-400 font-medium">
              <CheckCircle2 size={13} /> Logo uploaded & active
            </div>
          </div>
        ) : (
          <div className="text-center p-6">
            <Image size={28} className="text-slate-500 mx-auto mb-2" />
            <div className="text-xs text-slate-400 font-semibold mb-1">Upload Corporate Logo</div>
            <p className="text-[0.7rem] text-slate-500 m-0 max-w-[260px]">
              Accepts PNG or JPG up to 2MB. Logo will automatically format inside the letterhead header.
            </p>
          </div>
        )}
      </div>

      <div className="pt-2 border-t border-white/[0.04] flex justify-end">
        <label className="btn bg-primary/10 border border-primary/20 hover:bg-primary/20 text-primary text-xs font-semibold py-3 px-5 rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-all duration-200 text-center select-none w-full sm:w-auto">
          {uploading ? (
            <>
              <Loader2 className="animate-spin" size={15} />
              Uploading Logo...
            </>
          ) : (
            <>
              <Upload size={15} />
              Select Logo File
            </>
          )}
          <input
            type="file"
            accept="image/png, image/jpeg"
            onChange={handleLogoUpload}
            disabled={uploading || loading}
            className="hidden"
          />
        </label>
      </div>
    </div>
  );
};
