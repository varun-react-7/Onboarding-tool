import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Eye, EyeOff, User, Loader2 } from 'lucide-react';

interface ArtifactPreviewModalProps {
  title: string;
  content: string;
  onClose: () => void;
  onDownload?: () => void;
  agentName?: string;
  generatedAt?: string;
  isDownloading?: boolean;
}

export const ArtifactPreviewModal: React.FC<ArtifactPreviewModalProps> = ({
  title,
  content,
  onClose,
  onDownload,
  agentName,
  generatedAt,
  isDownloading
}) => {
  const [isPreviewActive, setIsPreviewActive] = useState(true);

  const renderContent = (text: string) => {
    if (!text) return <div className="text-muted">No content available.</div>;

    const lines = text.split('\n');
    const elements: React.ReactNode[] = [];
    let listBuffer: { ordered: boolean; items: React.ReactNode[] } | null = null;
    let tableRows: string[][] = [];
    let inTable = false;

    const parseInline = (raw: string): React.ReactNode => {
      const parts = raw.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
      return parts.map((p, i) => {
        if (p.startsWith('**') && p.endsWith('**'))
          return <strong key={i}>{p.slice(2, -2)}</strong>;
        if (p.startsWith('*') && p.endsWith('*'))
          return <em key={i}>{p.slice(1, -1)}</em>;
        if (p.startsWith('`') && p.endsWith('`'))
          return <code key={i} style={{ background: 'rgba(255,255,255,0.08)', padding: '1px 5px', borderRadius: 4, fontSize: '0.9em', fontFamily: 'monospace' }}>{p.slice(1, -1)}</code>;
        return p;
      });
    };

    const flushList = (idx: number) => {
      if (!listBuffer) return;
      const Tag = listBuffer.ordered ? 'ol' : 'ul';
      elements.push(
        <Tag key={`list-${idx}`} style={{ paddingLeft: '1.5rem', margin: '0.5rem 0 1rem', color: '#cbd5e1', fontSize: '0.875rem', lineHeight: 1.7 }}>
          {listBuffer.items.map((item, i) => <li key={i}>{item}</li>)}
        </Tag>
      );
      listBuffer = null;
    };

    const flushTable = (idx: number) => {
      if (!tableRows.length) return;
      elements.push(
        <div key={`tbl-${idx}`} style={{ overflowX: 'auto', margin: '1rem 0' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
            <thead>
              <tr>{tableRows[0].map((c, i) => <th key={i} style={{ padding: '8px 12px', textAlign: 'left', borderBottom: '1px solid rgba(148,163,184,0.2)', color: 'var(--primary)', fontWeight: 600 }}>{parseInline(c)}</th>)}</tr>
            </thead>
            <tbody>
              {tableRows.slice(1).map((row, ri) => (
                <tr key={ri} style={{ borderBottom: '1px solid rgba(148,163,184,0.08)' }}>
                  {row.map((c, ci) => <td key={ci} style={{ padding: '7px 12px', color: '#cbd5e1' }}>{parseInline(c)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      tableRows = [];
    };

    lines.forEach((line, i) => {
      const t = line.trim();

      // Table row
      if (t.startsWith('|') && t.endsWith('|')) {
        if (/^\|[\s\-:|]+\|$/.test(t)) { inTable = true; return; }
        flushList(i);
        inTable = true;
        tableRows.push(t.slice(1, -1).split('|').map(c => c.trim()));
        return;
      }
      if (inTable) { flushTable(i); inTable = false; }

      // HR
      if (/^---+$/.test(t)) {
        flushList(i);
        elements.push(<hr key={i} style={{ border: 'none', borderTop: '1px solid rgba(255,255,255,0.08)', margin: '1.25rem 0' }} />);
        return;
      }

      // Headings
      const hm = t.match(/^(#{1,3})\s+(.+)/);
      if (hm) {
        flushList(i);
        const level = hm[1].length;
        const sizes = ['1.3rem', '1.1rem', '0.95rem'];
        const mtops = ['2rem', '1.5rem', '1.2rem'];
        elements.push(
          <div key={i} style={{ fontSize: sizes[level - 1], fontWeight: 600, color: level === 1 ? '#ffffff' : level === 2 ? 'var(--primary)' : '#94a3b8', marginTop: mtops[level - 1], marginBottom: '0.5rem' }}>
            {parseInline(hm[2])}
          </div>
        );
        return;
      }

      // Checkbox list
      const cbm = t.match(/^- \[([ x])\]\s+(.+)/);
      if (cbm) {
        if (!listBuffer || listBuffer.ordered) { flushList(i); listBuffer = { ordered: false, items: [] }; }
        listBuffer.items.push(<><input type="checkbox" readOnly checked={cbm[1] === 'x'} style={{ marginRight: 6, accentColor: 'var(--primary)' }} />{parseInline(cbm[2])}</>);
        return;
      }

      // Unordered list
      const ulm = t.match(/^[-*]\s+(.+)/);
      if (ulm) {
        if (!listBuffer || listBuffer.ordered) { flushList(i); listBuffer = { ordered: false, items: [] }; }
        listBuffer.items.push(parseInline(ulm[1]));
        return;
      }

      // Ordered list
      const olm = t.match(/^\d+\.\s+(.+)/);
      if (olm) {
        if (!listBuffer || !listBuffer.ordered) { flushList(i); listBuffer = { ordered: true, items: [] }; }
        listBuffer.items.push(parseInline(olm[1]));
        return;
      }

      flushList(i);

      if (!t) { elements.push(<div key={i} style={{ height: '0.5rem' }} />); return; }

      elements.push(
        <div key={i} style={{ fontSize: '0.875rem', color: '#cbd5e1', lineHeight: 1.7, marginBottom: '0.35rem' }}>
          {parseInline(t)}
        </div>
      );
    });

    flushList(lines.length);
    flushTable(lines.length);
    return elements;
  };

  return createPortal(
    <div className="animate-fade-in fixed inset-0 bg-slate-950/95 backdrop-blur-md z-[999999] flex items-center justify-center p-2 sm:p-4 md:p-8">
      <div className="glass w-full max-w-5xl h-[90vh] flex flex-col rounded-3xl overflow-hidden border border-surface-border shadow-2xl">
        {/* Modal Header - Fixed */}
        <div className="px-6 py-4 border-b border-surface-border flex justify-between items-center bg-surface-light">
          <div className="flex items-center gap-4">
            <h2 className="text-primary m-0 text-xl md:text-2xl font-bold">{title} Preview</h2>
            <button 
              onClick={() => setIsPreviewActive(!isPreviewActive)}
              className="btn btn-secondary text-xs px-3 py-1.5 h-auto rounded-md flex items-center gap-1.5"
            >
              {isPreviewActive ? <><EyeOff size={14} /> View Raw Source</> : <><Eye size={14} /> Smart Preview</>}
            </button>
          </div>
          <div className="flex items-center gap-4">
            {onDownload && (
              <button 
                onClick={onDownload} 
                className="btn btn-primary px-5 py-2.5 rounded-xl text-sm flex items-center gap-1.5"
                disabled={isDownloading}
              >
                {isDownloading ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Download size={16} />
                )}
                {isDownloading ? 'Downloading...' : 'Download'}
              </button>
            )}
            <button 
              onClick={onClose}
              className="btn btn-secondary p-2 rounded-full w-10 h-10 flex items-center justify-center text-2xl"
            >
              ×
            </button>
          </div>
        </div>

        {/* Modal Content - Scrollable */}
        <div className="custom-scrollbar flex-1 overflow-y-auto p-6 md:p-12 bg-surface">
          <div 
            className={`bg-slate-900 p-6 md:p-12 rounded-lg leading-relaxed text-sm md:text-base text-slate-300 border border-slate-800 shadow-inner break-words ${
              isPreviewActive ? 'whitespace-normal font-sans' : 'whitespace-pre-wrap font-mono'
            }`}
          >
            {isPreviewActive ? renderContent(content) : content}
          </div>
        </div>

        {/* Optional footer metadata */}
        {(agentName || generatedAt) && (
          <div className="px-6 py-3 border-t border-white/5 flex justify-between items-center bg-slate-950/40">
            <span className="text-xs text-slate-500">
              {generatedAt ? `Generated on ${generatedAt}` : ''}
            </span>
            {agentName && (
              <span className="inline-flex items-center gap-1.5 bg-white/5 px-3 py-1.5 rounded-full text-xs text-slate-400">
                <User size={12} /> {agentName}
              </span>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
