import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Calendar,
  DollarSign,
  BookOpen,
  User,
  Settings,
  FileText,
  Loader2,
  ArrowLeft,
  ArrowRight,
  Check,
  ShieldAlert,
  Lock,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  Building2,
  CreditCard,
  Scale,
  PenTool,
  SlidersHorizontal,
  Rocket,
  Shield,
  Clock,
  Paperclip,
} from 'lucide-react';
import { useContractClauses } from '../hooks/useContractClauses';
import { usePricingModels } from '../../pricing-configuration/hooks/usePricingModels';
import { useContractConfig } from '../hooks/useContractConfig';
import type { Project, Client } from '../../../types';

interface ContractWizardProps {
  project: Project;
  client: Client;
  onGenerate: (contractConfig: any, letterheadFile?: File | null) => Promise<void>;
  onClose: () => void;
}

export const ContractWizard: React.FC<ContractWizardProps> = ({
  project,
  client,
  onGenerate,
  onClose
}) => {
  const [step, setStep] = useState(1);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  // Lock background scroll while modal is open
  useEffect(() => {
    const mainContent = document.querySelector('.main-content') as HTMLElement | null;
    const prev = mainContent?.style.overflow ?? '';
    if (mainContent) mainContent.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    return () => {
      if (mainContent) mainContent.style.overflow = prev;
      document.body.style.overflow = '';
    };
  }, []);

  // Core Hooks
  const { clauses, loading: loadingClauses } = useContractClauses();
  const { models } = usePricingModels();
  const { config: companyConfig, getSignaturePreview } = useContractConfig();

  // Wizard State Variables
  const [effectiveDate, setEffectiveDate] = useState(new Date().toISOString().split('T')[0]);
  const [pricingModelId, setPricingModelId] = useState<string>('none');
  const [selectedClauseIds, setSelectedClauseIds] = useState<string[]>([]);
  const [hasSignature, setHasSignature] = useState<boolean>(false);
  const [embedSignature, setEmbedSignature] = useState(true);

  // ── Letterhead State removed — letterhead is now configured globally in
  // Contract Config → Letterhead tab and applied automatically to every contract.
  const letterheadFile = null;
  
  // Signatories
  const [sigAgencyName, setSigAgencyName] = useState('');
  const [sigAgencyTitle, setSigAgencyTitle] = useState('Chief Executive Officer');
  const [sigClientName, setSigClientName] = useState('');
  const [sigClientTitle, setSigClientTitle] = useState('Authorized Representative');

  // Custom Scope Variables & Additional Terms
  const [supportHours, setSupportHours] = useState('10');
  const [warrantyPeriodDays, setWarrantyPeriodDays] = useState('90');
  const [additionalTerms, setAdditionalTerms] = useState('');

  // Fetch signature presence
  useEffect(() => {
    const checkSignaturePresence = async () => {
      try {
        const preview = await getSignaturePreview();
        setHasSignature(!!preview);
      } catch (err) {
        console.error("Failed to check signature presence", err);
        setHasSignature(false);
      }
    };
    checkSignaturePresence();
  }, [getSignaturePreview]);

  // Initializing signatory defaults once loaded
  useEffect(() => {
    if (companyConfig) {
      setSigAgencyName(companyConfig.contract_ceo_name || '');
    }
  }, [companyConfig]);

  // Set default pricing model if one exists and select default clauses
  useEffect(() => {
    if (models.length > 0) {
      if (project.pricing_model_id && models.some(m => m.id === project.pricing_model_id)) {
        setPricingModelId(project.pricing_model_id);
      } else {
        const def = models.find(m => m.is_default);
        if (def) {
          setPricingModelId(def.id);
        } else {
          setPricingModelId(models[0].id);
        }
      }
    }
  }, [models, project.pricing_model_id]);

  useEffect(() => {
    if (clauses.length > 0) {
      const initialSelected = clauses
        .filter(c => c.is_required || c.is_active)
        .map(c => c.id);
      setSelectedClauseIds(initialSelected);
    }
  }, [clauses]);

  const handleNext = () => setStep(prev => Math.min(prev + 1, 6));
  const handleBack = () => setStep(prev => Math.max(prev - 1, 1));

  const toggleClause = (id: string, isRequired: boolean) => {
    if (isRequired) return;
    setSelectedClauseIds(prev =>
      prev.includes(id) ? prev.filter(cId => cId !== id) : [...prev, id]
    );
  };

  // ── Letterhead Handlers removed (letterhead now global in Contract Config) ──

  const handleFinalize = async () => {
    setGenerating(true);
    setGenError(null);

    const wizardConfig = {
      effective_date: effectiveDate,
      pricing_model_id: pricingModelId === 'none' ? undefined : pricingModelId,
      signatory_agency_name: sigAgencyName,
      signatory_agency_title: sigAgencyTitle,
      signatory_client_name: sigClientName,
      signatory_client_title: sigClientTitle,
      included_clause_ids: selectedClauseIds,
      custom_variables: {
        support_hours_monthly: Number(supportHours) || 10,
        warranty_period_days: Number(warrantyPeriodDays) || 90,
      },
      additional_terms: additionalTerms || undefined,
      generate_signature: embedSignature,
    };

    try {
      await onGenerate(wizardConfig, letterheadFile);
    } catch (err: any) {
      setGenError(err.message || 'Failed to generate contract document. Please verify inputs.');
      setGenerating(false);
    }
  };

  const selectedModel = pricingModelId === 'none' ? null : models.find(m => m.id === pricingModelId);

  const stepsList = [
    { label: 'Basic Info',     num: 1, icon: <Building2 size={14} /> },
    { label: 'Pricing',        num: 2, icon: <CreditCard size={14} /> },
    { label: 'Legal Clauses',  num: 3, icon: <Scale size={14} /> },
    { label: 'Signatories',    num: 4, icon: <PenTool size={14} /> },
    { label: 'Scope & SLA',    num: 5, icon: <SlidersHorizontal size={14} /> },
    { label: 'Finalize',       num: 6, icon: <Rocket size={14} /> },
  ];

  const inputCls = 'w-full bg-[#0a1628] border border-white/10 rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-sky-500/60 focus:ring-2 focus:ring-sky-500/10 transition-all placeholder:text-slate-600';
  const labelCls = 'block text-[11px] font-semibold text-slate-400 uppercase tracking-widest mb-1.5';

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 backdrop-blur-2xl p-4 animate-fade-in"
      style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0 }}
    >

      {/* ── Modal Shell ─────────────────────────────────────────── */}
      <div className="w-full max-w-[900px] flex flex-col bg-[#07111f] rounded-2xl border border-white/[0.08] shadow-[0_40px_80px_-20px_rgba(0,0,0,0.9)] overflow-hidden"
        style={{ maxHeight: 'min(92vh, 92dvh)' }}
      >

        {/* ── Gradient accent bar ─── */}
        <div className="h-[3px] w-full bg-gradient-to-r from-sky-500 via-violet-500 to-sky-400 shrink-0" />

        {/* ── Header ─────────────────────────────────────────────── */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.06] shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-500/20 to-violet-500/20 border border-sky-500/20 flex items-center justify-center text-sky-400">
              <FileText size={18} />
            </div>
            <div>
              <h2 className="m-0 text-[15px] font-bold text-white leading-tight">AI Contract Compiler</h2>
              <p className="m-0 text-[11px] text-slate-500 mt-0.5">
                <span className="text-slate-400 font-medium">{project.name}</span>
                <span className="text-slate-600 mx-1.5">·</span>
                <span className="text-slate-400 font-medium">{client.name}</span>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={generating}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-200 hover:bg-white/[0.06] transition-all cursor-pointer border-none bg-transparent disabled:opacity-40"
          >
            <X size={17} />
          </button>
        </div>

        {/* ── Stepper ─────────────────────────────────────────────── */}
        <div className="px-6 py-4 border-b border-white/[0.05] shrink-0">
          <div className="flex items-center">
            {stepsList.map((s, idx) => {
              const done   = step > s.num;
              const active = step === s.num;
              return (
                <React.Fragment key={s.num}>
                  <div className="flex flex-col items-center gap-1.5 min-w-0">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center transition-all duration-300 shrink-0 ${
                      done
                        ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/30'
                        : active
                        ? 'bg-gradient-to-br from-sky-500 to-violet-500 text-white shadow-lg shadow-sky-500/30 scale-110'
                        : 'bg-white/[0.04] border border-white/10 text-slate-600'
                    }`}>
                      {done ? <Check size={13} strokeWidth={2.5} /> : s.icon}
                    </div>
                    <span className={`text-[9px] font-bold uppercase tracking-wider whitespace-nowrap hidden sm:block ${
                      active ? 'text-sky-400' : done ? 'text-emerald-400' : 'text-slate-600'
                    }`}>{s.label}</span>
                  </div>
                  {idx < stepsList.length - 1 && (
                    <div className={`h-[2px] flex-1 mx-2 rounded-full transition-all duration-500 ${
                      step > s.num ? 'bg-emerald-500/60' : 'bg-white/[0.06]'
                    }`} />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* ── Error banner ─────────────────────────────────────────── */}
        {genError && (
          <div className="mx-6 mt-4 flex items-start gap-3 p-3.5 rounded-xl bg-rose-500/[0.08] border border-rose-500/20 text-rose-400 text-sm shrink-0">
            <ShieldAlert size={16} className="shrink-0 mt-0.5" />
            <span className="text-[12px] leading-relaxed">{genError}</span>
          </div>
        )}

        {/* ── Step body ───────────────────────────────────────────── */}
        <div className="flex-1 overflow-y-auto px-6 py-5 custom-scrollbar">

          {/* STEP 1 */}
          {step === 1 && (
            <div className="flex flex-col gap-6 animate-fade-in">
              <div>
                <h3 className="text-base font-bold text-white m-0 flex items-center gap-2">
                  <Calendar size={16} className="text-sky-400" /> Basic Information
                </h3>
                <p className="text-[12px] text-slate-500 mt-1 m-0">Set the contract effective date, review your corporate profile, and optionally upload a client letterhead.</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Effective Date / Sign Date <span className="text-rose-400 normal-case">*</span></label>
                  <input
                    type="date"
                    className={inputCls + ' [color-scheme:dark]'}
                    value={effectiveDate}
                    onChange={(e) => setEffectiveDate(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className={labelCls}>Document Template</label>
                  <div className="flex items-center gap-2.5 bg-emerald-500/[0.06] border border-emerald-500/20 rounded-xl px-4 py-3">
                    <div className="w-5 h-5 rounded-full bg-emerald-500/20 flex items-center justify-center shrink-0">
                      <Check size={11} className="text-emerald-400" strokeWidth={3} />
                    </div>
                    <span className="text-[12px] font-semibold text-emerald-300">Standard Master Services Agreement</span>
                  </div>
                </div>
              </div>

              {/* Company profile card */}
              <div className="rounded-xl border border-sky-500/15 bg-sky-500/[0.04] p-5">
                <div className="flex items-center gap-2 mb-4">
                  <Shield size={13} className="text-sky-400" />
                  <span className="text-[11px] font-bold uppercase tracking-widest text-sky-400">Company Profile Review</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    { label: 'Entity', value: companyConfig.contract_company_name },
                    { label: 'CEO / Auth Rep', value: companyConfig.contract_ceo_name },
                    { label: 'Registered Office', value: companyConfig.contract_company_address },
                  ].map(({ label, value }) => (
                    <div key={label} className="bg-white/[0.02] rounded-lg px-3.5 py-3 border border-white/[0.04]">
                      <div className="text-[9px] uppercase tracking-widest text-slate-600 mb-1">{label}</div>
                      <div className={`text-[12px] font-semibold ${value ? 'text-slate-200' : 'text-rose-400'}`}>
                        {value || 'Not configured'}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* ── Letterhead info note ── */}
              <div className="rounded-xl border border-violet-500/15 bg-violet-500/[0.04] p-4 flex items-start gap-3">
                <Paperclip size={13} className="text-violet-400 shrink-0 mt-0.5" />
                <p className="text-[11px] text-slate-400 leading-relaxed m-0">
                  Letterhead is configured globally in <strong className="text-violet-300">Contract Config → Letterhead</strong>.
                  If one is saved there, it will be applied automatically as the background of this contract.
                </p>
              </div>
            </div>
          )}

          {/* STEP 2 */}
          {step === 2 && (
            <div className="flex flex-col gap-6 animate-fade-in">
              <div>
                <h3 className="text-base font-bold text-white m-0 flex items-center gap-2">
                  <DollarSign size={16} className="text-sky-400" /> Pricing Framework
                </h3>
                <p className="text-[12px] text-slate-500 mt-1 m-0">Select a billing model or use the optional SOW fallback.</p>
              </div>

              <div className="flex flex-col gap-2">
                {/* None option */}
                <div
                  onClick={() => setPricingModelId('none')}
                  className={`flex items-center gap-4 p-4 rounded-xl border cursor-pointer transition-all duration-200 ${
                    pricingModelId === 'none'
                      ? 'border-amber-500/40 bg-amber-500/[0.06]'
                      : 'border-white/[0.06] bg-white/[0.01] hover:border-white/[0.12] hover:bg-white/[0.03]'
                  }`}
                >
                  <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 transition-all ${
                    pricingModelId === 'none' ? 'border-amber-400' : 'border-slate-600'
                  }`}>
                    {pricingModelId === 'none' && <div className="w-2 h-2 rounded-full bg-amber-400" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-semibold text-slate-200">No Pricing (SOW Fallback)</span>
                      <span className="text-[9px] uppercase tracking-widest font-bold text-amber-400 bg-amber-400/10 px-2 py-0.5 rounded-full">Optional</span>
                    </div>
                    <p className="text-[11px] text-slate-500 m-0 mt-0.5">Billing governed under separate Statements of Work</p>
                  </div>
                </div>

                {models.filter(m => m.is_active).map(m => (
                  <div
                    key={m.id}
                    onClick={() => setPricingModelId(m.id)}
                    className={`flex items-start gap-4 p-4 rounded-xl border cursor-pointer transition-all duration-200 ${
                      pricingModelId === m.id
                        ? 'border-sky-500/40 bg-sky-500/[0.06]'
                        : 'border-white/[0.06] bg-white/[0.01] hover:border-white/[0.12] hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className={`w-4 h-4 mt-0.5 rounded-full border-2 flex items-center justify-center shrink-0 transition-all ${
                      pricingModelId === m.id ? 'border-sky-400' : 'border-slate-600'
                    }`}>
                      {pricingModelId === m.id && <div className="w-2 h-2 rounded-full bg-sky-400" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[13px] font-semibold text-slate-200">{m.name}</span>
                        <span className="text-[9px] uppercase tracking-wider font-bold text-sky-400 bg-sky-400/10 px-2 py-0.5 rounded-full">{m.model_type}</span>
                        {m.is_default && <span className="text-[9px] uppercase tracking-wider font-bold text-violet-400 bg-violet-400/10 px-2 py-0.5 rounded-full">Default</span>}
                      </div>
                      <div className="flex items-center gap-4 mt-1.5 flex-wrap">
                        {m.total_amount != null && (
                          <span className="text-[11px] text-slate-400">{m.currency} <strong className="text-slate-200">{m.total_amount.toLocaleString()}</strong></span>
                        )}
                        {m.hourly_rate != null && (
                          <span className="text-[11px] text-slate-400">{m.currency} <strong className="text-slate-200">{m.hourly_rate.toLocaleString()}</strong>/hr</span>
                        )}
                        <span className="text-[11px] text-slate-400">{m.tax_label} <strong className="text-slate-200">{m.tax_rate}%</strong></span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {pricingModelId === 'none' ? (
                <div className="p-4 rounded-xl bg-amber-500/[0.04] border border-amber-500/15 text-[11px] text-slate-400 italic leading-relaxed">
                  "Fees, milestones, and payment disbursements shall be governed under separate mutually agreed Statements of Work (SOWs) signed by both Parties..."
                </div>
              ) : selectedModel && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { label: 'Model', value: selectedModel.model_type.toUpperCase() },
                    { label: 'Currency', value: selectedModel.currency },
                    { label: 'Tax', value: `${selectedModel.tax_label} @ ${selectedModel.tax_rate}%` },
                    { label: 'Late Penalty', value: `${selectedModel.late_payment_penalty_percent}%/mo` },
                  ].map(({ label, value }) => (
                    <div key={label} className="bg-white/[0.02] rounded-lg px-3 py-2.5 border border-white/[0.04]">
                      <div className="text-[9px] uppercase tracking-widest text-slate-600 mb-1">{label}</div>
                      <div className="text-[12px] font-bold text-slate-200">{value}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* STEP 3 */}
          {step === 3 && (
            <div className="flex flex-col gap-5 animate-fade-in">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-base font-bold text-white m-0 flex items-center gap-2">
                    <BookOpen size={16} className="text-sky-400" /> Legal Clauses
                  </h3>
                  <p className="text-[12px] text-slate-500 mt-1 m-0">Toggle clauses to bundle into the MSA. Locked clauses are required by law.</p>
                </div>
                <div className="shrink-0 text-[11px] font-bold text-sky-400 bg-sky-400/10 px-3 py-1.5 rounded-full border border-sky-400/20">
                  {selectedClauseIds.length} selected
                </div>
              </div>

              {loadingClauses ? (
                <div className="flex flex-col items-center justify-center py-12 gap-3">
                  <Loader2 className="animate-spin text-sky-500" size={26} />
                  <span className="text-[12px] text-slate-500">Loading clause library...</span>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {clauses.map(c => {
                    const isSelected = selectedClauseIds.includes(c.id);
                    return (
                      <div
                        key={c.id}
                        onClick={() => toggleClause(c.id, c.is_required)}
                        className={`group flex items-start gap-3.5 p-4 rounded-xl border transition-all duration-200 ${
                          c.is_required
                            ? 'border-amber-500/20 bg-amber-500/[0.04] cursor-not-allowed'
                            : isSelected
                            ? 'border-sky-500/30 bg-sky-500/[0.05] hover:bg-sky-500/[0.08] cursor-pointer'
                            : 'border-white/[0.05] bg-transparent hover:border-white/[0.10] hover:bg-white/[0.02] cursor-pointer'
                        }`}
                      >
                        <div className={`w-5 h-5 rounded mt-0.5 shrink-0 flex items-center justify-center border transition-all ${
                          c.is_required
                            ? 'border-amber-500/50 bg-amber-500/20'
                            : isSelected
                            ? 'border-sky-500 bg-sky-500'
                            : 'border-slate-700 bg-transparent group-hover:border-slate-500'
                        }`}>
                          {c.is_required
                            ? <Lock size={9} className="text-amber-400" />
                            : isSelected
                            ? <Check size={11} className="text-white" strokeWidth={3} />
                            : null
                          }
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[13px] font-semibold text-slate-200">{c.title}</span>
                            <span className="text-[9px] uppercase tracking-wider font-bold bg-white/[0.05] text-slate-500 px-2 py-0.5 rounded-full">{c.category}</span>
                            {c.is_required && (
                              <span className="text-[9px] uppercase tracking-wider font-bold text-amber-400 bg-amber-400/10 px-2 py-0.5 rounded-full">Required</span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 m-0 mt-1 leading-relaxed line-clamp-2">{c.body}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* STEP 4 */}
          {step === 4 && (
            <div className="flex flex-col gap-6 animate-fade-in">
              <div>
                <h3 className="text-base font-bold text-white m-0 flex items-center gap-2">
                  <User size={16} className="text-sky-400" /> Signatories
                </h3>
                <p className="text-[12px] text-slate-500 mt-1 m-0">Confirm authorized signatories for both parties.</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Agency */}
                <div className="rounded-xl border border-white/[0.07] bg-white/[0.01] p-5 flex flex-col gap-4">
                  <div className="flex items-center gap-2 pb-3 border-b border-white/[0.05]">
                    <div className="w-7 h-7 rounded-lg bg-sky-500/10 border border-sky-500/20 flex items-center justify-center">
                      <Building2 size={13} className="text-sky-400" />
                    </div>
                    <span className="text-[12px] font-bold text-slate-200">Agency Signatory</span>
                  </div>
                  <div>
                    <label className={labelCls}>Full Name</label>
                    <input type="text" className={inputCls} value={sigAgencyName} onChange={(e) => setSigAgencyName(e.target.value)} required />
                  </div>
                  <div>
                    <label className={labelCls}>Title / Designation</label>
                    <input type="text" className={inputCls} value={sigAgencyTitle} onChange={(e) => setSigAgencyTitle(e.target.value)} required />
                  </div>
                </div>

                {/* Client */}
                <div className="rounded-xl border border-white/[0.07] bg-white/[0.01] p-5 flex flex-col gap-4">
                  <div className="flex items-center gap-2 pb-3 border-b border-white/[0.05]">
                    <div className="w-7 h-7 rounded-lg bg-violet-500/10 border border-violet-500/20 flex items-center justify-center">
                      <User size={13} className="text-violet-400" />
                    </div>
                    <span className="text-[12px] font-bold text-slate-200">Client Signatory</span>
                  </div>
                  <div>
                    <label className={labelCls}>Representative Name</label>
                    <input type="text" className={inputCls} placeholder="e.g. Varun Kumar" value={sigClientName} onChange={(e) => setSigClientName(e.target.value)} required />
                  </div>
                  <div>
                    <label className={labelCls}>Title / Designation</label>
                    <input type="text" className={inputCls} placeholder="e.g. Managing Director" value={sigClientTitle} onChange={(e) => setSigClientTitle(e.target.value)} required />
                  </div>
                </div>
              </div>

              {/* Signature status */}
              <div className={`flex items-center justify-between p-4 rounded-xl border ${
                hasSignature
                  ? 'border-emerald-500/20 bg-emerald-500/[0.04]'
                  : 'border-amber-500/20 bg-amber-500/[0.04]'
              }`}>
                <div className="flex items-center gap-3">
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                    hasSignature ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-400'
                  }`}>
                    {hasSignature ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
                  </div>
                  <div>
                    <div className="text-[12px] font-bold text-slate-200">
                      {hasSignature ? 'CEO Signature Ready' : 'No CEO Signature Found'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {hasSignature
                        ? 'Digitized signature will be embedded in the contract.'
                        : 'Enable below to auto-generate a handwriting signature.'}
                    </div>
                  </div>
                </div>
                <label className="flex items-center gap-2 cursor-pointer select-none shrink-0">
                  <div
                    className={`w-10 h-5 rounded-full transition-all duration-300 relative ${
                      embedSignature ? 'bg-sky-500' : 'bg-slate-700'
                    }`}
                    onClick={() => setEmbedSignature(v => !v)}
                  >
                    <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all duration-300 ${
                      embedSignature ? 'left-[22px]' : 'left-0.5'
                    }`} />
                  </div>
                  <span className="text-[11px] font-semibold text-slate-300">{hasSignature ? 'Embed' : 'Auto-generate'}</span>
                </label>
              </div>
            </div>
          )}

          {/* STEP 5 */}
          {step === 5 && (
            <div className="flex flex-col gap-6 animate-fade-in">
              <div>
                <h3 className="text-base font-bold text-white m-0 flex items-center gap-2">
                  <Settings size={16} className="text-sky-400" /> Scope & SLA Metrics
                </h3>
                <p className="text-[12px] text-slate-500 mt-1 m-0">Define support allowances, warranty clauses, and optional annexures.</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Monthly Support Allowance <span className="normal-case text-slate-600">(hours)</span></label>
                  <div className="relative">
                    <input
                      type="number"
                      className={inputCls + ' pr-16'}
                      value={supportHours}
                      onChange={(e) => setSupportHours(e.target.value)}
                    />
                    <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-600">hrs/mo</span>
                  </div>
                </div>
                <div>
                  <label className={labelCls}>Warranty Period <span className="normal-case text-slate-600">(days)</span></label>
                  <div className="relative">
                    <input
                      type="number"
                      className={inputCls + ' pr-16'}
                      value={warrantyPeriodDays}
                      onChange={(e) => setWarrantyPeriodDays(e.target.value)}
                    />
                    <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-600">days</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {[
                  { icon: <Clock size={14} />, label: 'Response SLA', value: `${Math.round(Number(supportHours) / 4)}h avg`, color: 'text-sky-400 bg-sky-400/10' },
                  { icon: <Shield size={14} />, label: 'Warranty', value: `${warrantyPeriodDays} days`, color: 'text-violet-400 bg-violet-400/10' },
                ].map(({ icon, label, value, color }) => (
                  <div key={label} className="bg-white/[0.02] rounded-xl border border-white/[0.05] p-4 flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${color}`}>{icon}</div>
                    <div>
                      <div className="text-[9px] uppercase tracking-widest text-slate-600">{label}</div>
                      <div className="text-[13px] font-bold text-slate-200">{value}</div>
                    </div>
                  </div>
                ))}
              </div>

              <div>
                <label className={labelCls}>Additional Terms & SOW Annexures <span className="normal-case text-slate-600">(optional)</span></label>
                <textarea
                  className={inputCls + ' resize-none leading-relaxed'}
                  placeholder="e.g. Schedule A: Detailed server deployment milestones..."
                  rows={4}
                  value={additionalTerms}
                  onChange={(e) => setAdditionalTerms(e.target.value)}
                />
              </div>
            </div>
          )}

          {/* STEP 6 */}
          {step === 6 && (
            <div className="flex flex-col gap-5 animate-fade-in">
              <div>
                <h3 className="text-base font-bold text-white m-0 flex items-center gap-2">
                  <Sparkles size={16} className="text-sky-400" /> Review & Compile
                </h3>
                <p className="text-[12px] text-slate-500 mt-1 m-0">Verify all configurations before the AI synthesizes your contract document.</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  {
                    icon: <Calendar size={15} />,
                    label: 'Regulatory Timeline',
                    color: 'text-sky-400 bg-sky-400/10 border-sky-400/15',
                    items: [
                      { k: 'Effective Date', v: effectiveDate },
                      { k: 'Project', v: project.name },
                      { k: 'Client', v: client.name },
                    ],
                  },
                  {
                    icon: <CreditCard size={15} />,
                    label: 'Financial Framework',
                    color: 'text-violet-400 bg-violet-400/10 border-violet-400/15',
                    items: pricingModelId === 'none'
                      ? [{ k: 'Mode', v: 'SOW Fallback (No Pricing)' }]
                      : [
                          { k: 'Model', v: selectedModel?.name ?? '—' },
                          { k: 'Type', v: selectedModel?.model_type?.toUpperCase() ?? '—' },
                          { k: 'Tax', v: `${selectedModel?.tax_label} @ ${selectedModel?.tax_rate}%` },
                        ],
                  },
                  {
                    icon: <Scale size={15} />,
                    label: 'Legal Clauses',
                    color: 'text-emerald-400 bg-emerald-400/10 border-emerald-400/15',
                    items: [
                      { k: 'Bundled', v: `${selectedClauseIds.length} clauses` },
                    ],
                  },
                  {
                    icon: <PenTool size={15} />,
                    label: 'Signatories',
                    color: 'text-amber-400 bg-amber-400/10 border-amber-400/15',
                    items: [
                      { k: 'Agency', v: sigAgencyName || '—' },
                      { k: 'Client', v: sigClientName || '—' },
                    ],
                  },
                ].map(({ icon, label, color, items }) => (
                  <div key={label} className="rounded-xl border border-white/[0.07] bg-white/[0.01] p-4 flex flex-col gap-3">
                    <div className={`flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest ${color.split(' ')[0]}`}>
                      <div className={`w-6 h-6 rounded-md flex items-center justify-center ${color.split(' ').slice(1).join(' ')}`}>{icon}</div>
                      {label}
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {items.map(({ k, v }) => (
                        <div key={k} className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-500">{k}</span>
                          <span className="text-[11px] font-semibold text-slate-300 truncate max-w-[55%] text-right">{v}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {/* Letterhead summary on review step — now global */}
              <div className="flex items-center gap-3 p-3.5 rounded-xl border border-violet-500/15 bg-violet-500/[0.04]">
                <div className="w-7 h-7 rounded-lg bg-violet-500/15 text-violet-400 flex items-center justify-center shrink-0">
                  <Paperclip size={13} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-[11px] font-bold text-slate-300">Letterhead</div>
                  <div className="text-[10px] text-slate-500">Applied from global config if configured — check Contract Config → Letterhead</div>
                </div>
              </div>

              {/* Generating state */}
              {generating && (
                <div className="flex flex-col items-center justify-center py-10 gap-4 rounded-xl border border-sky-500/20 bg-sky-500/[0.04]">
                  <div className="relative">
                    <div className="w-12 h-12 rounded-full border-2 border-sky-500/20 flex items-center justify-center">
                      <Sparkles className="text-sky-400" size={22} />
                    </div>
                    <div className="absolute inset-0 rounded-full border-t-2 border-sky-500 animate-spin" />
                  </div>
                  <div className="text-center">
                    <div className="text-[13px] font-bold text-white">AI Agent Synthesizing Contract...</div>
                    <p className="text-[11px] text-slate-500 m-0 mt-1">
                      Building a fully validated DOCX artifact. This may take 15–30 seconds.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

        </div>

        {/* ── Footer ──────────────────────────────────────────────── */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-white/[0.06] bg-[#050d1a]/60 shrink-0">
          <button
            onClick={handleBack}
            disabled={step === 1 || generating}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-[12px] font-bold text-slate-400 hover:text-slate-200 bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.07] transition-all disabled:opacity-30 disabled:cursor-not-allowed select-none"
          >
            <ArrowLeft size={14} /> Back
          </button>

          <span className="text-[11px] text-slate-600 hidden sm:block">
            Step {step} of {stepsList.length}
          </span>

          {step < 6 ? (
            <button
              onClick={handleNext}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-[12px] font-bold text-white bg-gradient-to-r from-sky-500 to-violet-500 hover:from-sky-400 hover:to-violet-400 shadow-lg shadow-sky-500/20 transition-all active:scale-95 select-none"
            >
              Continue <ArrowRight size={14} />
            </button>
          ) : (
            <button
              onClick={handleFinalize}
              disabled={generating || !sigAgencyName || !sigClientName}
              className="flex items-center gap-2 px-6 py-2.5 rounded-xl text-[12px] font-bold text-white bg-gradient-to-r from-sky-500 to-violet-500 hover:from-sky-400 hover:to-violet-400 shadow-lg shadow-sky-500/25 transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed select-none"
            >
              {generating ? (
                <><Loader2 size={14} className="animate-spin" /> Compiling...</>
              ) : (
                <><Sparkles size={14} /> Compile & Generate</>
              )}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
