import React from 'react';
import type { ParameterType } from '../types/types';
import { PARAM_TYPE_META } from '../constants';

interface TypeBadgeProps {
  type: ParameterType;
}

const BADGE_STYLES: Record<ParameterType, string> = {
  evaluation: 'bg-sky-500/10 text-sky-400 border-sky-500/20',
  coaching: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  checklist: 'bg-orange-500/10 text-orange-400 border-orange-500/20',
  insight: 'bg-violet-500/10 text-violet-400 border-violet-500/20',
};

export const TypeBadge: React.FC<TypeBadgeProps> = ({ type }) => {
  const m = PARAM_TYPE_META[type] ?? PARAM_TYPE_META.evaluation;
  const styleClass = BADGE_STYLES[type] ?? BADGE_STYLES.evaluation;
  
  return (
    <span className={`px-[0.55rem] py-[0.18rem] rounded-full text-[0.68rem] font-bold tracking-wider uppercase border ${styleClass}`}>
      {m.label}
    </span>
  );
};
