import React, { useState, useEffect } from 'react';
import { X, Save, Loader2 } from 'lucide-react';
import { Dropdown } from '../../../components/ui/Dropdown';
import type { ContractClause } from '../../../types';

interface ClauseManageModalProps {
  clause?: ContractClause;
  onClose: () => void;
  onCreate: (data: Partial<ContractClause>) => Promise<any>;
  onUpdate: (id: string, data: Partial<ContractClause>) => Promise<any>;
}

const CATEGORY_OPTIONS = [
  { value: 'ip_rights',       label: 'Intellectual Property Rights' },
  { value: 'confidentiality', label: 'Confidentiality' },
  { value: 'warranty',        label: 'Warranty & Bug Fixes' },
  { value: 'payment',         label: 'Payment & Penalties' },
  { value: 'termination',     label: 'Termination' },
  { value: 'liability',       label: 'Limitation of Liability' },
  { value: 'governing_law',   label: 'Governing Law' },
  { value: 'other',           label: 'Other / Custom' },
];

export const ClauseManageModal: React.FC<ClauseManageModalProps> = ({
  clause,
  onClose,
  onCreate,
  onUpdate,
}) => {
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<Partial<ContractClause>>({
    category: 'ip_rights',
    title: '',
    body: '',
    is_required: false,
    display_order: 0,
  });

  useEffect(() => {
    if (clause) {
      setFormData({
        category: clause.category || 'ip_rights',
        title: clause.title || '',
        body: clause.body || '',
        is_required: !!clause.is_required,
        display_order: clause.display_order || 0,
      });
    }
  }, [clause]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: name === 'display_order' ? parseInt(value) || 0 : value,
    }));
  };

  const handleToggle = () => {
    setFormData((prev) => ({
      ...prev,
      is_required: !prev.is_required,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (clause?.id) {
        await onUpdate(clause.id, formData);
      } else {
        await onCreate(formData);
      }
    } catch (err) {
      console.error('Failed to save clause', err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/90 backdrop-blur-3xl p-4 animate-fade-in">
      <div className="glass card !bg-[#0b1220] w-full max-w-[540px] p-7 flex flex-col gap-5 relative border border-white/10 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.8)]">
        <button
          onClick={onClose}
          className="absolute right-6 top-6 p-1.5 text-slate-400 hover:text-slate-200 hover:bg-white/5 rounded-lg transition-all"
        >
          <X size={16} />
        </button>

        <div>
          <div className="font-bold text-[1.05rem] text-slate-100 mb-1">
            {clause ? 'Edit Contract Clause' : 'Create Contract Clause'}
          </div>
          <div className="text-xs text-slate-500">
            Define legal content and toggle requirement rules
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4 mt-2">
          <div>
            <label className="block text-[0.7rem] font-bold text-slate-500 uppercase tracking-widest mb-1.5">
              Category
            </label>
            <Dropdown
              options={CATEGORY_OPTIONS}
              value={formData.category as string}
              onChange={(val) => setFormData(prev => ({ ...prev, category: val }))}
              placeholder="Select category"
            />
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div className="col-span-2">
              <label className="block text-[0.7rem] font-bold text-slate-500 uppercase tracking-widest mb-1.5">
                Clause Title
              </label>
              <input
                type="text"
                name="title"
                value={formData.title}
                onChange={handleChange}
                placeholder="e.g. Right to Audit"
                className="w-full py-3 px-4 rounded-xl box-border bg-[#090d16] border border-white/[0.08] text-slate-300 text-sm focus:border-primary/40 outline-none transition-colors duration-200"
                required
              />
            </div>
            <div>
              <label className="block text-[0.7rem] font-bold text-slate-500 uppercase tracking-widest mb-1.5">
                Display Order
              </label>
              <input
                type="number"
                name="display_order"
                value={formData.display_order}
                onChange={handleChange}
                min="0"
                className="w-full py-3 px-4 rounded-xl box-border bg-[#090d16] border border-white/[0.08] text-slate-300 text-sm focus:border-primary/40 outline-none transition-colors duration-200"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-[0.7rem] font-bold text-slate-500 uppercase tracking-widest mb-1.5">
              Clause Body
            </label>
            <textarea
              name="body"
              value={formData.body}
              onChange={handleChange}
              placeholder="Enter full legal text..."
              rows={6}
              className="w-full py-3 px-4 rounded-xl box-border bg-[#090d16] border border-white/[0.08] text-slate-300 text-sm focus:border-primary/40 outline-none resize-none transition-colors duration-200 leading-relaxed font-sans"
              required
            />
          </div>

          <div className="flex items-center justify-between p-4 rounded-xl bg-white/[0.02] border border-white/[0.05] mt-1.5">
            <div>
              <div className="text-xs font-semibold text-slate-200">Force Clause Requirement</div>
              <div className="text-[0.65rem] text-slate-500 mt-0.5">
                Required clauses are locked in the generation wizard and cannot be unselected.
              </div>
            </div>
            <button
              type="button"
              onClick={handleToggle}
              className={`w-11 h-6 rounded-full transition-colors relative outline-none border-none shrink-0 cursor-pointer flex items-center ${
                formData.is_required ? 'bg-primary' : 'bg-slate-700'
              }`}
            >
              <span
                className={`w-4.5 h-4.5 rounded-full bg-white transition-all absolute top-[3.5px] ${
                  formData.is_required ? 'right-[4px]' : 'left-[4px]'
                }`}
              />
            </button>
          </div>

          <div className="flex justify-end gap-3 mt-4 pt-4 border-t border-white/[0.05]">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="btn bg-slate-800/50 hover:bg-slate-800 border border-white/5 text-slate-400 text-xs px-5 py-3 rounded-xl transition-all"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary flex items-center gap-2 text-xs px-5 py-3 rounded-xl"
            >
              {loading ? <Loader2 className="animate-spin" size={14} /> : <Save size={14} />}
              {loading ? 'Saving...' : 'Save Clause'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
