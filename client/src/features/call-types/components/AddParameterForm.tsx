import React, { useState } from 'react';
import { X, Loader2, Plus } from 'lucide-react';
import { Dropdown } from '../../../components/ui/Dropdown';
import type { ParameterType, CallTypeParameter } from '../types/types';
import { PARAM_TYPE_META } from '../constants';

interface AddParameterFormProps {
  callTypeId: string;
  color: string;
  onAdd: (id: string, d: Partial<CallTypeParameter>) => Promise<unknown>;
  onCancel: () => void;
}

export const AddParameterForm: React.FC<AddParameterFormProps> = ({
  callTypeId,
  color,
  onAdd,
  onCancel,
}) => {
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    parameter_key: '',
    label: '',
    description: '',
    prompt_fragment: '',
    parameter_type: 'evaluation' as ParameterType,
    is_required: true,
  });

  const submit = async () => {
    if (!form.parameter_key.trim() || !form.label.trim() || !form.prompt_fragment.trim()) return;
    setSaving(true);
    await onAdd(callTypeId, form);
    setSaving(false);
    onCancel();
  };

  const inputClass = "w-full px-3 py-2 rounded-lg bg-slate-950/60 border border-white/10 text-slate-200 text-sm outline-none focus:border-sky-500 transition-colors";

  return (
    <div
      className="border rounded-xl p-5 mb-3.5 animate-fade-in"
      style={{
        backgroundColor: `${color}08`,
        borderColor: `${color}30`,
      }}
    >
      <div 
        className="text-[11px] font-extrabold mb-4 tracking-wider"
        style={{ color }}
      >
        + NEW PARAMETER
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-3">
        <div>
          <label className="text-[11px] text-slate-500 font-bold block mb-1 tracking-wider uppercase">KEY *</label>
          <input
            className={inputClass}
            placeholder="e.g. needs_identified"
            value={form.parameter_key}
            onChange={e =>
              setForm(f => ({
                ...f,
                parameter_key: e.target.value
                  .toLowerCase()
                  .replace(/[\s-]+/g, '_')
                  .replace(/[^a-z0-9_]/g, ''),
              }))
            }
          />
        </div>
        <div>
          <label className="text-[11px] text-slate-500 font-bold block mb-1 tracking-wider uppercase">LABEL *</label>
          <input
            className={inputClass}
            placeholder="e.g. Needs Identified"
            value={form.label}
            onChange={e => setForm(f => ({ ...f, label: e.target.value }))}
          />
        </div>
        <div>
          <label className="text-[11px] text-slate-500 font-bold block mb-1 tracking-wider uppercase">TYPE</label>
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
        <label className="text-[11px] text-slate-500 font-bold block mb-1 tracking-wider uppercase">DESCRIPTION</label>
        <input
          className={inputClass}
          placeholder="Tooltip text shown in UI"
          value={form.description}
          onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
        />
      </div>
      <div className="mb-3.5">
        <label className="text-[11px] text-slate-500 font-bold block mb-1 tracking-wider uppercase">
          AI PROMPT FRAGMENT *{' '}
          <span className="text-slate-600 font-medium tracking-normal">
            (injected verbatim into AI prompt)
          </span>
        </label>
        <textarea
          className={`${inputClass} resize-y min-h-[80px]`}
          rows={3}
          placeholder="e.g. Evaluate whether the rep uncovered the client's real pain points..."
          value={form.prompt_fragment}
          onChange={e => setForm(f => ({ ...f, prompt_fragment: e.target.value }))}
        />
      </div>
      <div className="flex items-center gap-4">
        <label className="flex items-center gap-2 cursor-pointer text-xs md:text-sm text-slate-500 font-medium select-none">
          <input
            type="checkbox"
            checked={form.is_required}
            onChange={e => setForm(f => ({ ...f, is_required: e.target.checked }))}
            className="rounded border-white/10 bg-slate-950/60 text-sky-500 focus:ring-sky-500"
          />
          Required (always injected into AI analysis)
        </label>
        <div className="ml-auto flex gap-2">
          <button
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-slate-400 font-semibold text-[0.85rem] cursor-pointer hover:bg-white/10 hover:text-white transition-all"
            onClick={onCancel}
          >
            <X size={13} /> Cancel
          </button>
          <button
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-semibold text-[0.85rem] cursor-pointer hover:brightness-110 transition-all border"
            style={{
              backgroundColor: `${color}18`,
              borderColor: `${color}40`,
              color,
            }}
            onClick={submit}
            disabled={saving}
          >
            {saving ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />} Add Parameter
          </button>
        </div>
      </div>
    </div>
  );
};
