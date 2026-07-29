import React, { useState } from 'react';
import { Edit3, Trash2, X, Loader2, Save } from 'lucide-react';
import { Dropdown } from '../../../components/ui/Dropdown';
import type { CallTypeParameter, ParameterType } from '../types/types';
import { PARAM_TYPE_META } from '../constants';
import { TypeBadge } from './TypeBadge';

interface ParameterRowProps {
  param: CallTypeParameter;
  onUpdate: (id: string, d: Partial<CallTypeParameter>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export const ParameterRow: React.FC<ParameterRowProps> = ({
  param,
  onUpdate,
  onDelete,
}) => {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    label: param.label,
    description: param.description ?? '',
    prompt_fragment: param.prompt_fragment,
    parameter_type: param.parameter_type,
    is_required: param.is_required,
  });

  const save = async () => {
    setSaving(true);
    await onUpdate(param.id, form);
    setSaving(false);
    setEditing(false);
  };

  if (editing) {
    return (
      <div className="bg-sky-500/5 border border-sky-500/20 rounded-xl p-5 mb-3 animate-fade-in">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <div>
            <label className="text-[0.73rem] text-slate-500 font-bold block mb-1 tracking-[0.04em]">LABEL</label>
            <input
              className="w-full px-3 py-2 rounded-lg bg-slate-950/60 border border-white/10 text-slate-200 text-sm outline-none focus:border-sky-500 transition-colors"
              value={form.label}
              onChange={e => setForm(f => ({ ...f, label: e.target.value }))}
            />
          </div>
          <div>
            <label className="text-[0.73rem] text-slate-500 font-bold block mb-1 tracking-[0.04em]">TYPE</label>
            <Dropdown
              options={Object.keys(PARAM_TYPE_META).map(t => ({
                value: t,
                label: PARAM_TYPE_META[t as ParameterType].label,
              }))}
              value={form.parameter_type}
              onChange={val => setForm(f => ({ ...f, parameter_type: val as ParameterType }))}
            />
          </div>
        </div>
        <div className="mb-3">
          <label className="text-[0.73rem] text-slate-500 font-bold block mb-1 tracking-[0.04em]">DESCRIPTION</label>
          <input
            className="w-full px-3 py-2 rounded-lg bg-slate-950/60 border border-white/10 text-slate-200 text-sm outline-none focus:border-sky-500 transition-colors"
            value={form.description}
            onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
            placeholder="Tooltip text"
          />
        </div>
        <div className="mb-3.5">
          <label className="text-[0.73rem] text-slate-500 font-bold block mb-1 tracking-[0.04em]">
            AI PROMPT FRAGMENT
          </label>
          <textarea
            className="w-full px-3 py-2 rounded-lg bg-slate-950/60 border border-white/10 text-slate-200 text-sm outline-none focus:border-sky-500 transition-colors resize-y min-h-[80px]"
            value={form.prompt_fragment}
            onChange={e => setForm(f => ({ ...f, prompt_fragment: e.target.value }))}
            rows={3}
          />
        </div>
        <div className="flex items-center gap-4">
          <label className="flex items-center gap-2 cursor-pointer text-[0.82rem] text-slate-500 font-medium select-none">
            <input
              type="checkbox"
              checked={form.is_required}
              onChange={e => setForm(f => ({ ...f, is_required: e.target.checked }))}
              className="rounded border-white/10 bg-slate-950/60 text-sky-500 focus:ring-sky-500"
            />
            Required (always injected)
          </label>
          <div className="ml-auto flex gap-2">
            <button
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-slate-400 font-semibold text-[0.85rem] cursor-pointer hover:bg-white/10 hover:text-white transition-all"
              onClick={() => setEditing(false)}
            >
              <X size={13} /> Cancel
            </button>
            <button
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-500/10 border border-sky-500/30 text-sky-400 font-semibold text-[0.85rem] cursor-pointer hover:bg-sky-500/20 hover:text-sky-300 transition-all disabled:opacity-50"
              onClick={save}
              disabled={saving}
            >
              {saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Save
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-4 p-3.5 rounded-lg bg-white/[0.02] border border-white/5 hover:border-white/10 mb-2 transition-all duration-200">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2.5 mb-1 flex-wrap">
          <span className="font-semibold text-slate-200 text-[0.88rem]">{param.label}</span>
          <TypeBadge type={param.parameter_type} />
          {param.is_required && <span className="text-[0.63rem] text-amber-500 font-extrabold tracking-[0.06em]">REQUIRED</span>}
        </div>
        {param.description && <div className="text-[0.78rem] text-slate-500 mb-1.5">{param.description}</div>}
        <div className="text-[0.77rem] text-slate-400 bg-black/30 p-2 px-3 rounded-md border-l-2 border-sky-500/30 font-mono leading-relaxed">{param.prompt_fragment}</div>
      </div>
      <div className="flex gap-1.5 flex-shrink-0">
        <button
          className="w-8 h-8 rounded-lg flex items-center justify-center border border-white/10 text-slate-400 hover:border-sky-500 hover:text-sky-500 hover:bg-sky-500/10 transition-all duration-200"
          onClick={() => setEditing(true)}
        >
          <Edit3 size={13} />
        </button>
        <button
          className="w-8 h-8 rounded-lg flex items-center justify-center border border-white/10 text-slate-400 hover:border-red-500 hover:text-red-500 hover:bg-red-500/10 transition-all duration-200"
          onClick={() => onDelete(param.id)}
        >
          <Trash2 size={13} />
        </button>
      </div>
    </div>
  );
};
