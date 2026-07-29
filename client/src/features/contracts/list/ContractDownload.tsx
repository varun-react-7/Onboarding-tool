import React, { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { useAuthStore } from '../../../stores/authStore';

interface ContractDownloadProps {
  contractId: string;
  contractRef: string;
  format: 'docx' | 'pdf';
  label: string;
  variant?: 'primary' | 'secondary';
}

export const ContractDownload: React.FC<ContractDownloadProps> = ({
  contractId,
  contractRef,
  format,
  label,
  variant = 'secondary'
}) => {
  const [downloading, setDownloading] = useState(false);
  const session = useAuthStore(state => state.session);

  const handleDownload = async () => {
    setDownloading(true);
    try {
      const url = `${import.meta.env.VITE_API_BASE_URL}/contracts/${contractId}/download?fmt=${format}`;
      const token = session?.access_token;
      
      const response = await fetch(url, {
        method: 'GET',
        headers: token ? { 'Authorization': `Bearer ${token}` } : {},
      });

      if (!response.ok) {
        throw new Error(`Server returned status ${response.status}`);
      }

      const blob = await response.blob();
      const blobUrl = window.URL.createObjectURL(blob);

      // Read filename from Content-Disposition header set by the server
      // e.g. attachment; filename="varun-makwana-project-contract-20260525-143022.pdf"
      let filename = `Contract_${contractRef}.${format}`; // fallback
      const disposition = response.headers.get('Content-Disposition');
      if (disposition) {
        const match = disposition.match(/filename[^;=\n]*=(['"]?)([^'"\n;]+)\1/);
        if (match?.[2]) filename = match[2].trim();
      }

      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      
      // Cleanup
      document.body.removeChild(a);
      window.URL.revokeObjectURL(blobUrl);
    } catch (err) {
      console.error('Failed to download contract file', err);
      alert('Failed to download contract file. Please try again.');
    } finally {
      setDownloading(false);
    }
  };

  const baseStyles = "px-4 py-2.5 rounded-xl text-xs font-bold transition-all duration-200 flex items-center justify-center gap-1.5 cursor-pointer outline-none select-none border";
  const styles = variant === 'primary' 
    ? `${baseStyles} bg-primary hover:bg-primary/95 text-white border-primary/20 shadow-lg shadow-primary/10 active:scale-95` 
    : `${baseStyles} bg-white/5 hover:bg-white/10 text-slate-300 border-white/10 active:scale-95`;

  return (
    <button
      onClick={handleDownload}
      disabled={downloading}
      className={`${styles} disabled:opacity-50 disabled:cursor-not-allowed`}
      title={`Download ${format.toUpperCase()}`}
    >
      {downloading ? (
        <Loader2 size={14} className="animate-spin text-inherit" />
      ) : (
        <Download size={14} className="text-inherit" />
      )}
      {downloading ? 'Downloading...' : label}
    </button>
  );
};
