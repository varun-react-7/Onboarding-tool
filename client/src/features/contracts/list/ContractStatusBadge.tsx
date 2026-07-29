import React from 'react';
import type { Contract } from '../../../types';

interface ContractStatusBadgeProps {
  status: Contract['status'];
}

export const ContractStatusBadge: React.FC<ContractStatusBadgeProps> = ({ status }) => {
  const styles: Record<Contract['status'], { label: string; bg: string; text: string; dot: string }> = {
    draft: {
      label: 'Draft',
      bg: 'bg-slate-500/10 border-slate-500/20',
      text: 'text-slate-400',
      dot: 'bg-slate-400',
    },
    sent: {
      label: 'Sent',
      bg: 'bg-sky-500/10 border-sky-500/20',
      text: 'text-sky-400',
      dot: 'bg-sky-400',
    },
    under_review: {
      label: 'Under Review',
      bg: 'bg-amber-500/10 border-amber-500/20',
      text: 'text-amber-400 animate-pulse',
      dot: 'bg-amber-400',
    },
    signed: {
      label: 'Signed',
      bg: 'bg-emerald-500/10 border-emerald-500/20',
      text: 'text-emerald-400',
      dot: 'bg-emerald-400',
    },
    cancelled: {
      label: 'Cancelled',
      bg: 'bg-rose-500/10 border-rose-500/20',
      text: 'text-rose-400',
      dot: 'bg-rose-400',
    },
  };

  const style = styles[status] || styles.draft;

  return (
    <span className={`inline-flex items-center gap-1.5 px-3 py-1 text-[10px] font-bold uppercase tracking-wider rounded-full border ${style.bg} ${style.text}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
      {style.label}
    </span>
  );
};
