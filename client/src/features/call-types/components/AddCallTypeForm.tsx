import React, { useState } from 'react';
import { Plus, X, Loader2 } from 'lucide-react';
import { Dropdown } from '../../../components/ui/Dropdown';
import type { CallType } from '../types/types';
import { ICON_OPTIONS, COLOR_OPTIONS } from '../constants';

interface AddCallTypeFormProps {
  onAdd: (d: Partial<CallType>) => Promise<void>;
  onCancel: () => void;
}

export const AddCallTypeForm: React.FC<AddCallTypeFormProps> = ({
  onAdd,
  onCancel,
}) => {
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ name: '', description: '', color: '#38bdf8', icon: 'phone' });

  const submit = async () => {
    if (!form.name.trim()) return;
    setSaving(true);
    await onAdd(form);
    setSaving(false);
    onCancel();
  };

  const inputClass = "w-full px-3.5 py-2 rounded-lg bg-slate-950/60 border border-white/10 text-slate-200 text-sm outline-none focus:border-sky-500 transition-colors";

  return (
    <div className="bg-surface rounded-[14px] border border-green-500/25 p-6 mb-4 shadow-[0_0_0_1px_rgba(34,197,94,0.08)]">
      <div className="text-[11px] text-[#34d399] font-extrabold mb-5 tracking-wider">
        + NEW CALL TYPE
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
        <div>
          <label className="text-[11px] text-slate-500 font-bold block mb-1 tracking-wider uppercase">NAME *</label>
          <input
            className={inputClass}
            placeholder="e.g. Discovery Call"
            value={form.name}
            onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
          />
        </div>
        <div>
          <label className="text-[11px] text-slate-500 font-bold block mb-1 tracking-wider uppercase">ICON</label>
          <Dropdown
            options={ICON_OPTIONS.map(i => ({ value: i, label: i }))}
            value={form.icon}
            onChange={val => setForm(f => ({ ...f, icon: val }))}
            placeholder="Select icon"
          />
        </div>
      </div>
      <div className="mb-3">
        <label className="text-[11px] text-slate-500 font-bold block mb-1 tracking-wider uppercase">DESCRIPTION</label>
        <input
          className={inputClass}
          placeholder="Short description of this call type"
          value={form.description}
          onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
        />
      </div>
      <div className="mb-5">
        <label className="text-[11px] text-slate-500 font-bold block mb-2 tracking-wider uppercase">COLOUR</label>
        <div className="flex gap-2 flex-wrap">
          {COLOR_OPTIONS.map(c => (
            <div
              key={c}
              onClick={() => setForm(f => ({ ...f, color: c }))}
              className={`w-[26px] h-[26px] rounded-full cursor-pointer transition-all duration-150 ${
                form.color === c ? 'border-3 border-white' : 'border-3 border-transparent'
              }`}
              style={{
                backgroundColor: c,
                boxShadow: form.color === c ? `0 0 0 2px ${c}` : 'none',
              }}
            />
          ))}
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <button
          className="btn btn-secondary px-4 py-2 text-slate-400 text-sm flex items-center gap-1.5 cursor-pointer"
          onClick={onCancel}
        >
          <X size={14} /> Cancel
        </button>
        <button
          className="btn px-4 py-2 bg-green-500/10 border border-green-500/30 hover:bg-green-500/20 text-[#34d399] font-semibold text-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          onClick={submit}
          disabled={saving}
        >
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Create
        </button>
      </div>
    </div>
  );
};
