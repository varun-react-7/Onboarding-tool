import React, { useState } from 'react';
import { DollarSign, Plus, Trash2, Edit, Star, CheckCircle2, Loader2, X, PlusCircle, AlertCircle } from 'lucide-react';
import { usePricingModels } from '../hooks/usePricingModels';
import { PermissionGate } from '../../../components/auth/PermissionGate';
import { useModal } from '../../../components/ui/Modal';
import { Dropdown } from '../../../components/ui/Dropdown';
import type { PricingModel } from '../types/types';

const MODEL_TYPE_OPTIONS = [
  { value: 'fixed',     label: 'Fixed Price' },
  { value: 'milestone', label: 'Milestone Based' },
  { value: 'hourly',    label: 'Hourly Billing' },
  { value: 'retainer',  label: 'Monthly Retainer' },
  { value: 'hybrid',    label: 'Hybrid' },
];

export const PricingModelsPanel: React.FC = () => {
  const {
    models,
    loading,
    error,
    createModel,
    updateModel,
    setDefault,
    deleteModel,
  } = usePricingModels();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingModel, setEditingModel] = useState<PricingModel | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const { alert: showAlert, confirm } = useModal();

  // Form states
  const [name, setName] = useState('');
  const [modelType, setModelType] = useState<PricingModel['model_type']>('fixed');
  const [currency, setCurrency] = useState('INR');
  const [totalAmount, setTotalAmount] = useState<number | ''>('');
  const [hourlyRate, setHourlyRate] = useState<number | ''>('');
  const [monthlyRetainer, setMonthlyRetainer] = useState<number | ''>('');
  const [overageRate, setOverageRate] = useState<number | ''>('');
  const [taxLabel, setTaxLabel] = useState('GST');
  const [taxRate, setTaxRate] = useState<number>(18);
  const [penaltyPercent, setPenaltyPercent] = useState<number>(2);
  const [isDefaultCheckbox, setIsDefaultCheckbox] = useState(false);

  // Milestones schedule list state
  const [milestones, setMilestones] = useState<Array<{ milestone: string; amount: number; due: string }>>([]);

  const openCreateModal = () => {
    setEditingModel(undefined);
    setName('');
    setModelType('fixed');
    setCurrency('INR');
    setTotalAmount('');
    setHourlyRate('');
    setMonthlyRetainer('');
    setOverageRate('');
    setTaxLabel('GST');
    setTaxRate(18);
    setPenaltyPercent(2);
    setIsDefaultCheckbox(false);
    setMilestones([]);
    setIsModalOpen(true);
  };

  const openEditModal = (model: PricingModel) => {
    setEditingModel(model);
    setName(model.name || '');
    setModelType(model.model_type || 'fixed');
    setCurrency(model.currency || 'INR');
    setTotalAmount(model.total_amount ?? '');
    setHourlyRate(model.hourly_rate ?? '');
    setMonthlyRetainer(model.monthly_retainer ?? '');
    setOverageRate(model.overage_rate ?? '');
    setTaxLabel(model.tax_label || 'GST');
    setTaxRate(model.tax_rate ?? 18);
    setPenaltyPercent(model.late_payment_penalty_percent ?? 2);
    setIsDefaultCheckbox(!!model.is_default);

    let parsedSchedule = [];
    if (model.payment_schedule) {
      parsedSchedule = Array.isArray(model.payment_schedule)
        ? model.payment_schedule
        : typeof model.payment_schedule === 'string'
        ? JSON.parse(model.payment_schedule)
        : [];
    }
    setMilestones(parsedSchedule);
    setIsModalOpen(true);
  };

  const handleAddMilestone = () => {
    setMilestones((prev) => [...prev, { milestone: '', amount: 0, due: '' }]);
  };

  const handleRemoveMilestone = (index: number) => {
    setMilestones((prev) => prev.filter((_, i) => i !== index));
  };

  const handleMilestoneChange = (index: number, key: string, val: any) => {
    setMilestones((prev) =>
      prev.map((item, i) => (i === index ? { ...item, [key]: val } : item))
    );
  };

  const handleSetDefault = async (id: string, name: string) => {
    try {
      await setDefault(id);
      showAlert({
        title: 'Activated',
        message: `"${name}" is now the default pricing model.`,
        variant: 'success',
      });
    } catch (err: any) {
      showAlert({
        title: 'Error',
        message: err.message || 'Failed to update default model.',
        variant: 'error',
      });
    }
  };

  const handleDelete = (id: string, modelName: string) => {
    confirm({
      title: 'Delete Pricing Model',
      message: `Are you sure you want to delete "${modelName}"?`,
      variant: 'danger',
      onConfirm: async () => {
        try {
          await deleteModel(id);
          showAlert({
            title: 'Deleted',
            message: 'Pricing model archived successfully.',
            variant: 'success',
          });
        } catch (err: any) {
          showAlert({
            title: 'Error',
            message: err.message || 'Failed to delete pricing model.',
            variant: 'error',
          });
        }
      }
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validations
    if (modelType === 'milestone') {
      const sumOfMilestones = milestones.reduce((sum, item) => sum + item.amount, 0);
      if (totalAmount && sumOfMilestones !== totalAmount) {
        showAlert({
          title: 'Validation Error',
          message: `The sum of milestone amounts (${currency} ${sumOfMilestones.toLocaleString()}) must equal the total amount (${currency} ${Number(totalAmount).toLocaleString()}).`,
          variant: 'error',
        });
        return;
      }
    }

    setSubmitting(true);
    const payload: Partial<PricingModel> = {
      name,
      model_type: modelType,
      currency,
      tax_label: taxLabel,
      tax_rate: taxRate,
      late_payment_penalty_percent: penaltyPercent,
      is_default: isDefaultCheckbox,
      payment_schedule: milestones,
      total_amount: modelType === 'fixed' || modelType === 'milestone' ? Number(totalAmount) || undefined : undefined,
      hourly_rate: modelType === 'hourly' || modelType === 'hybrid' ? Number(hourlyRate) || undefined : undefined,
      monthly_retainer: modelType === 'retainer' || modelType === 'hybrid' ? Number(monthlyRetainer) || undefined : undefined,
      overage_rate: modelType === 'retainer' || modelType === 'hybrid' ? Number(overageRate) || undefined : undefined,
    };

    try {
      if (editingModel?.id) {
        await updateModel(editingModel.id, payload);
        showAlert({
          title: 'Success',
          message: 'Pricing model updated successfully.',
          variant: 'success',
        });
      } else {
        await createModel(payload);
        showAlert({
          title: 'Success',
          message: 'Pricing model created successfully.',
          variant: 'success',
        });
      }
      setIsModalOpen(false);
    } catch (err: any) {
      showAlert({
        title: 'Error',
        message: err.message || 'Failed to save pricing model.',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center p-10">
        <Loader2 className="animate-spin text-primary" size={36} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-5 text-center text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl">
        Failed to load pricing models: {error}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 animate-fade-in">
      <div className="glass card p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between pb-4 border-b border-white/[0.06] flex-wrap gap-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-primary/10 rounded-lg text-primary">
              <DollarSign size={18} />
            </div>
            <div>
              <div className="font-bold text-sm">Pricing Models</div>
              <div className="text-xs text-slate-500">Configure financial frameworks and milestones for contracts</div>
            </div>
          </div>
          <PermissionGate permission="pricing.manage">
            <button
              onClick={openCreateModal}
              className="btn btn-primary flex items-center gap-2 text-xs py-2.5 px-4"
            >
              <Plus size={14} /> Add Pricing Model
            </button>
          </PermissionGate>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-2">
          {models.length === 0 ? (
            <div className="col-span-2 text-center text-xs text-slate-500 py-10 italic">
              No pricing models defined. Please create one.
            </div>
          ) : (
            models.map((model) => (
              <div
                key={model.id}
                className={`p-5 rounded-2xl border transition-all duration-200 relative group flex flex-col justify-between ${
                  model.is_default
                    ? 'bg-primary/5 border-primary/25 shadow-lg'
                    : 'bg-white/[0.01] border-white/[0.05] hover:bg-white/[0.02]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-3 mb-2">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-slate-200">{model.name}</span>
                      <span className="text-[0.6rem] uppercase tracking-wider font-extrabold px-2 py-0.5 rounded-full bg-white/[0.06] text-slate-400">
                        {model.model_type}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {model.is_default ? (
                        <span className="flex items-center gap-1 text-[0.6rem] font-bold text-amber-400 bg-amber-400/10 px-2 py-0.5 rounded-full shrink-0">
                          <Star size={10} fill="currentColor" /> Default
                        </span>
                      ) : (
                        <PermissionGate permission="pricing.manage">
                          <button
                            onClick={() => handleSetDefault(model.id, model.name)}
                            className="text-[0.65rem] font-semibold text-slate-500 hover:text-amber-400 transition-colors bg-white/5 hover:bg-white/10 px-2 py-0.5 rounded-full outline-none border-none cursor-pointer"
                          >
                            Set Default
                          </button>
                        </PermissionGate>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5 mt-3">
                    {model.model_type === 'fixed' || model.model_type === 'milestone' ? (
                      <div className="text-xs text-slate-400 font-medium">
                        Total Amount:{' '}
                        <strong className="text-slate-200">
                          {model.currency} {model.total_amount?.toLocaleString()}
                        </strong>
                      </div>
                    ) : null}

                    {model.model_type === 'hourly' && (
                      <div className="text-xs text-slate-400 font-medium">
                        Hourly Rate:{' '}
                        <strong className="text-slate-200">
                          {model.currency} {model.hourly_rate?.toLocaleString()} / hr
                        </strong>
                      </div>
                    )}

                    {model.model_type === 'retainer' && (
                      <div className="text-xs text-slate-400 font-medium">
                        Monthly Retainer:{' '}
                        <strong className="text-slate-200">
                          {model.currency} {model.monthly_retainer?.toLocaleString()}
                        </strong>{' '}
                        · Overage Rate:{' '}
                        <strong className="text-slate-200">
                          {model.currency} {model.overage_rate?.toLocaleString()} / hr
                        </strong>
                      </div>
                    )}

                    <div className="text-[0.7rem] text-slate-500">
                      Taxes: {model.tax_label} @ {model.tax_rate}% · Penalty:{' '}
                      {model.late_payment_penalty_percent}% / mo
                    </div>
                  </div>
                </div>

                <div className="flex justify-end gap-2 border-t border-white/[0.04] pt-3.5 mt-4 opacity-100 group-hover:opacity-100 transition-opacity">
                  <PermissionGate permission="pricing.manage">
                    <button
                      onClick={() => openEditModal(model)}
                      className="btn bg-slate-800/60 hover:bg-slate-800 text-slate-300 text-[0.7rem] font-semibold py-1.5 px-3 rounded-lg flex items-center gap-1.5 transition-colors border border-white/5"
                    >
                      <Edit size={12} /> Edit
                    </button>
                    <button
                      onClick={() => handleDelete(model.id, model.name)}
                      className="btn bg-red-500/10 hover:bg-red-500/20 text-red-400 text-[0.7rem] font-semibold py-1.5 px-3 rounded-lg flex items-center gap-1.5 transition-colors border border-red-500/10"
                    >
                      <Trash2 size={12} /> Delete
                    </button>
                  </PermissionGate>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/90 backdrop-blur-3xl p-4 animate-fade-in">
          <div className="glass card !bg-[#0b1220] w-full max-w-[620px] max-h-[90vh] overflow-y-auto p-7 flex flex-col gap-5 relative border border-white/10 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.8)] custom-scrollbar">
            <button
              onClick={() => setIsModalOpen(false)}
              className="absolute right-6 top-6 p-1.5 text-slate-400 hover:text-slate-200 hover:bg-white/5 rounded-lg transition-all"
            >
              <X size={16} />
            </button>

            <div>
              <div className="font-bold text-[1.05rem] text-slate-100 mb-1">
                {editingModel ? 'Edit Pricing Model' : 'Create Pricing Model'}
              </div>
              <div className="text-xs text-slate-500">
                Setup core financial fields, tax labels, and milestones
              </div>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col gap-4 mt-2">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[0.7rem] font-bold text-slate-500 uppercase tracking-widest mb-1.5">
                    Model Name
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Standard Milestone Plan"
                    className="w-full py-3 px-4 rounded-xl box-border bg-[#090d16] border border-white/[0.08] text-slate-300 text-sm focus:border-primary/40 outline-none transition-colors"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[0.7rem] font-bold text-slate-500 uppercase tracking-widest mb-1.5">
                    Model Type
                  </label>
                  <Dropdown
                    options={MODEL_TYPE_OPTIONS}
                    value={modelType}
                    onChange={(val) => setModelType(val as PricingModel['model_type'])}
                    placeholder="Select model type"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4">
                <div>
                  <label className="block text-[0.7rem] font-bold text-slate-500 uppercase tracking-widest mb-1.5">
                    Currency
                  </label>
                  <input
                    type="text"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    placeholder="INR"
                    className="w-full py-3 px-4 rounded-xl box-border bg-[#090d16] border border-white/[0.08] text-slate-300 text-sm focus:border-primary/40 outline-none transition-colors"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[0.7rem] font-bold text-slate-500 uppercase tracking-widest mb-1.5">
                    Tax Label
                  </label>
                  <input
                    type="text"
                    value={taxLabel}
                    onChange={(e) => setTaxLabel(e.target.value)}
                    placeholder="GST"
                    className="w-full py-3 px-4 rounded-xl box-border bg-[#090d16] border border-white/[0.08] text-slate-300 text-sm focus:border-primary/40 outline-none transition-colors"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[0.7rem] font-bold text-slate-500 uppercase tracking-widest mb-1.5">
                    Tax Rate (%)
                  </label>
                  <input
                    type="number"
                    value={taxRate}
                    onChange={(e) => setTaxRate(parseFloat(e.target.value) || 0)}
                    min="0"
                    step="0.01"
                    className="w-full py-3 px-4 rounded-xl box-border bg-[#090d16] border border-white/[0.08] text-slate-300 text-sm focus:border-primary/40 outline-none transition-colors"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                {(modelType === 'fixed' || modelType === 'milestone') && (
                  <div>
                    <label className="block text-[0.7rem] font-bold text-slate-500 uppercase tracking-widest mb-1.5">
                      Total Project Amount
                    </label>
                    <input
                      type="number"
                      value={totalAmount}
                      onChange={(e) => setTotalAmount(e.target.value === '' ? '' : Number(e.target.value))}
                      placeholder="e.g. 500000"
                      className="w-full py-3 px-4 rounded-xl box-border bg-[#090d16] border border-white/[0.08] text-slate-300 text-sm focus:border-primary/40 outline-none transition-colors"
                      required
                    />
                  </div>
                )}

                {(modelType === 'hourly' || modelType === 'hybrid') && (
                  <div>
                    <label className="block text-[0.7rem] font-bold text-slate-500 uppercase tracking-widest mb-1.5">
                      Hourly Rate ({currency})
                    </label>
                    <input
                      type="number"
                      value={hourlyRate}
                      onChange={(e) => setHourlyRate(e.target.value === '' ? '' : Number(e.target.value))}
                      placeholder="e.g. 1500"
                      className="w-full py-3 px-4 rounded-xl box-border bg-[#090d16] border border-white/[0.08] text-slate-300 text-sm focus:border-primary/40 outline-none transition-colors"
                      required
                    />
                  </div>
                )}

                {(modelType === 'retainer' || modelType === 'hybrid') && (
                  <>
                    <div>
                      <label className="block text-[0.7rem] font-bold text-slate-500 uppercase tracking-widest mb-1.5">
                        Monthly Retainer ({currency})
                      </label>
                      <input
                        type="number"
                        value={monthlyRetainer}
                        onChange={(e) => setMonthlyRetainer(e.target.value === '' ? '' : Number(e.target.value))}
                        placeholder="e.g. 50000"
                        className="w-full py-3 px-4 rounded-xl box-border bg-[#090d16] border border-white/[0.08] text-slate-300 text-sm focus:border-primary/40 outline-none transition-colors"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-[0.7rem] font-bold text-slate-500 uppercase tracking-widest mb-1.5">
                        Overage Rate ({currency}/hr)
                      </label>
                      <input
                        type="number"
                        value={overageRate}
                        onChange={(e) => setOverageRate(e.target.value === '' ? '' : Number(e.target.value))}
                        placeholder="e.g. 2000"
                        className="w-full py-3 px-4 rounded-xl box-border bg-[#090d16] border border-white/[0.08] text-slate-300 text-sm focus:border-primary/40 outline-none transition-colors"
                        required
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-[0.7rem] font-bold text-slate-500 uppercase tracking-widest mb-1.5">
                    Late Payment Penalty (% / Month)
                  </label>
                  <input
                    type="number"
                    value={penaltyPercent}
                    onChange={(e) => setPenaltyPercent(parseFloat(e.target.value) || 0)}
                    min="0"
                    step="0.01"
                    className="w-full py-3 px-4 rounded-xl box-border bg-[#090d16] border border-white/[0.08] text-slate-300 text-sm focus:border-primary/40 outline-none transition-colors"
                    required
                  />
                </div>
              </div>

              {/* Milestone schedule fields if type is milestone */}
              {modelType === 'milestone' && (
                <div className="border border-white/[0.06] rounded-2xl p-5 bg-white/[0.01] mt-3">
                  <div className="flex items-center justify-between pb-3 border-b border-white/[0.04] mb-4 flex-wrap gap-2">
                    <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">
                      Payment Schedule & Milestones
                    </span>
                    <button
                      type="button"
                      onClick={handleAddMilestone}
                      className="btn bg-primary/10 border border-primary/20 hover:bg-primary/20 text-primary text-[0.7rem] font-semibold py-1.5 px-3 rounded-lg flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <PlusCircle size={13} /> Add Milestone
                    </button>
                  </div>

                  <div className="flex flex-col gap-3 max-h-[220px] overflow-y-auto pr-1 custom-scrollbar">
                    {milestones.length === 0 ? (
                      <div className="text-center text-xs text-slate-500 py-6 italic">
                        No milestones added. Press button to add allocation.
                      </div>
                    ) : (
                      milestones.map((item, idx) => (
                        <div key={idx} className="flex gap-3 items-center">
                          <input
                            type="text"
                            value={item.milestone}
                            onChange={(e) => handleMilestoneChange(idx, 'milestone', e.target.value)}
                            placeholder="e.g. Design & Prototype Signup"
                            className="flex-[2] py-2 px-3 rounded-lg box-border bg-[#090d16] border border-white/[0.08] text-slate-300 text-xs focus:border-primary/40 outline-none"
                            required
                          />
                          <input
                            type="number"
                            value={item.amount || ''}
                            onChange={(e) => handleMilestoneChange(idx, 'amount', Number(e.target.value) || 0)}
                            placeholder="Amount"
                            className="flex-1 py-2 px-3 rounded-lg box-border bg-[#090d16] border border-white/[0.08] text-slate-300 text-xs focus:border-primary/40 outline-none"
                            required
                          />
                          <input
                            type="text"
                            value={item.due}
                            onChange={(e) => handleMilestoneChange(idx, 'due', e.target.value)}
                            placeholder="e.g. Week 4"
                            className="flex-1 py-2 px-3 rounded-lg box-border bg-[#090d16] border border-white/[0.08] text-slate-300 text-xs focus:border-primary/40 outline-none"
                            required
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveMilestone(idx)}
                            className="p-2 text-slate-500 hover:text-red-400 transition-colors cursor-pointer border-none bg-transparent"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))
                    )}
                  </div>

                  {totalAmount && milestones.length > 0 && (
                    <div className="mt-4 pt-3.5 border-t border-white/[0.04] flex items-center justify-between text-xs">
                      <span className="text-slate-500">
                        Sum of milestones:{' '}
                        <strong className="text-slate-300">
                          {currency} {milestones.reduce((sum, item) => sum + item.amount, 0).toLocaleString()}
                        </strong>
                      </span>
                      {milestones.reduce((sum, item) => sum + item.amount, 0) !== totalAmount ? (
                        <span className="text-amber-400 font-semibold flex items-center gap-1">
                          <AlertCircle size={13} /> Mismatch
                        </span>
                      ) : (
                        <span className="text-emerald-400 font-semibold flex items-center gap-1">
                          <CheckCircle2 size={13} /> Balanced
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between p-4 rounded-xl bg-white/[0.02] border border-white/[0.05] mt-1.5">
                <div>
                  <div className="text-xs font-semibold text-slate-200">Set as Master Default</div>
                  <div className="text-[0.65rem] text-slate-500 mt-0.5">
                    Newly generated contracts default to this model type unless explicitly overridden.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsDefaultCheckbox(!isDefaultCheckbox)}
                  className={`w-11 h-6 rounded-full transition-colors relative outline-none border-none shrink-0 cursor-pointer flex items-center ${
                    isDefaultCheckbox ? 'bg-primary' : 'bg-slate-700'
                  }`}
                >
                  <span
                    className={`w-4.5 h-4.5 rounded-full bg-white transition-all absolute top-[3.5px] ${
                      isDefaultCheckbox ? 'right-[4px]' : 'left-[4px]'
                    }`}
                  />
                </button>
              </div>

              <div className="flex justify-end gap-3 mt-4 pt-4 border-t border-white/[0.05]">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  disabled={submitting}
                  className="btn bg-slate-800/50 hover:bg-slate-800 border border-white/5 text-slate-400 text-xs px-5 py-3 rounded-xl transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="btn btn-primary flex items-center gap-2 text-xs px-5 py-3 rounded-xl"
                >
                  {submitting ? <Loader2 className="animate-spin" size={14} /> : <Star size={14} />}
                  {submitting ? 'Saving...' : 'Save Pricing Model'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
