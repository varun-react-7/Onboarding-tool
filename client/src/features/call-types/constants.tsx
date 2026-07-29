import React from 'react';
import {
  Phone, TrendingUp, Cpu, Rocket, RefreshCw, Users, Search, Star
} from 'lucide-react';
import type { ParameterType } from './types/types';

export const ICON_MAP: Record<string, React.ReactNode> = {
  phone:         <Phone size={16} />,
  'trending-up': <TrendingUp size={16} />,
  cpu:           <Cpu size={16} />,
  rocket:        <Rocket size={16} />,
  'refresh-cw':  <RefreshCw size={16} />,
  presentation:  <Users size={16} />,
  search:        <Search size={16} />,
  star:          <Star size={16} />,
};

export const ICON_OPTIONS = Object.keys(ICON_MAP);

export const COLOR_OPTIONS = [
  '#38bdf8', '#34d399', '#a78bfa', '#fb923c', '#facc15',
  '#f472b6', '#f87171', '#60a5fa', '#2dd4bf', '#c084fc',
];

export const PARAM_TYPE_META: Record<ParameterType, { label: string; color: string }> = {
  evaluation: { label: 'Evaluation', color: '#38bdf8' },
  coaching:   { label: 'Coaching',   color: '#34d399' },
  checklist:  { label: 'Checklist',  color: '#fb923c' },
  insight:    { label: 'Insight',    color: '#a78bfa' },
};
