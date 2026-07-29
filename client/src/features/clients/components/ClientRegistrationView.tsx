import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, ArrowRight, Loader2, Mail, Phone, MapPin, Globe, Building2, Users2, Flag } from 'lucide-react';
import { clientsApi } from '../api/api';
import { Dropdown } from '../../../components/ui/Dropdown';
import { usePricingModels } from '../../pricing-configuration/hooks/usePricingModels';

const COMPANY_SIZE_OPTIONS = ['Solo', '2-10', '11-50', '51-200', '200+'];

export const ClientRegistrationView = () => {
  const navigate = useNavigate();
  const { models: pricingModels } = usePricingModels();

  const [step, setStep] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Step 1 — Client fields
  const [clientName, setClientName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [companyWebsite, setCompanyWebsite] = useState('');
  const [industry, setIndustry] = useState('');
  const [companySize, setCompanySize] = useState('');
  const [country, setCountry] = useState('');
  const [clientId, setClientId] = useState<string | null>(null);

  // Step 2 — Project fields
  const [projectName, setProjectName] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [pricingModelId, setPricingModelId] = useState('');

  const validateStep1 = () => {
    const errs: Record<string, string> = {};
    if (!email.trim()) errs.email = 'Email is required';
    if (!phone.trim()) errs.phone = 'Phone is required';
    if (endDate && startDate && endDate < startDate) errs.endDate = 'End date must be after start date';
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const validateStep2 = () => {
    const errs: Record<string, string> = {};
    if (!projectName.trim()) errs.projectName = 'Project name is required';
    if (!startDate) errs.startDate = 'Start date is required';
    if (!endDate) errs.endDate = 'End date is required';
    if (endDate && startDate && endDate < startDate) errs.endDate = 'End date must be after start date';
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleRegisterClient = async () => {
    if (!validateStep1()) return;
    setIsSubmitting(true);
    setError('');
    try {
      const result = await clientsApi.createClient({
        name: clientName || undefined,
        email,
        phone,
        address: address || undefined,
        company_website: companyWebsite || undefined,
        industry: industry || undefined,
        company_size: companySize || undefined,
        country: country || undefined,
      });
      setClientId(result.data.id);
      setStep(2);
    } catch (err: any) {
      setError(err.message || 'Failed to create client');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegisterProject = async () => {
    if (!validateStep2() || !clientId) return;
    setIsSubmitting(true);
    setError('');
    try {
      const result = await clientsApi.createProject({
        client_id: clientId,
        name: projectName,
        description: description || undefined,
        start_date: startDate,
        end_date: endDate,
        pricing_model_id: pricingModelId || null,
      });
      navigate(`/projects/${result.data.id}/upload`);
    } catch (err: any) {
      setError(err.message || 'Failed to create project');
      setIsSubmitting(false);
    }
  };

  const inputClass = (field: string) =>
    `w-full bg-slate-950/50 border rounded-2xl px-5 py-3.5 text-white outline-none transition-all placeholder:text-slate-600 shadow-inner ${
      fieldErrors[field] ? 'border-red-500/60 focus:border-red-500' : 'border-white/10 focus:border-sky-500/50'
    }`;

  return (
    <div className="container animate-fade-in flex flex-col items-center">
      {/* Wizard Steps */}
      <div className="wizard-steps w-full max-w-[1000px]">
        <div className={`wizard-step ${step >= 1 ? 'active' : ''}`}>
          <div className="wizard-circle">{step > 1 ? <CheckCircle2 size={20} /> : '1'}</div>
          <span>CLIENT DETAILS</span>
        </div>
        <div className={`wizard-step ${step >= 2 ? 'active' : ''}`}>
          <div className="wizard-circle">{step > 2 ? <CheckCircle2 size={20} /> : '2'}</div>
          <span>PROJECT DETAILS</span>
        </div>
        <div className="wizard-step inactive">
          <div className="wizard-circle">3</div>
          <span>DATA UPLOAD</span>
        </div>
        <div className="wizard-step inactive">
          <div className="wizard-circle">4</div>
          <span>GENERATE DOCS</span>
        </div>
      </div>

      <div className="glass glass-panel w-full max-w-[680px]">
        {step === 1 ? (
          <>
            <h2 className="mb-1">Register New Client</h2>
            <p className="text-muted mb-8">Provide identity and contact details for the client workspace.</p>

            {error && <div className="mb-6 p-4 bg-red-500/10 border border-red-500/30 rounded-2xl text-red-400 text-sm">{error}</div>}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mb-5">
              {/* Client Name */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                  <Building2 size={12} className="inline mr-1" /> Client / Company Name <span className="text-slate-600 font-normal">(optional)</span>
                </label>
                <input
                  type="text"
                  className={inputClass('clientName')}
                  placeholder="e.g. Acme Corp"
                  value={clientName}
                  onChange={e => setClientName(e.target.value)}
                  disabled={isSubmitting}
                />
              </div>

              {/* Email */}
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                  <Mail size={12} className="inline mr-1" /> Email <span className="text-red-400">*</span>
                </label>
                <input
                  type="email"
                  className={inputClass('email')}
                  placeholder="contact@acme.com"
                  value={email}
                  onChange={e => { setEmail(e.target.value); setFieldErrors(p => ({ ...p, email: '' })); }}
                  disabled={isSubmitting}
                />
                {fieldErrors.email && <p className="text-red-400 text-xs mt-1.5">{fieldErrors.email}</p>}
              </div>

              {/* Phone */}
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                  <Phone size={12} className="inline mr-1" /> Phone <span className="text-red-400">*</span>
                </label>
                <input
                  type="tel"
                  className={inputClass('phone')}
                  placeholder="+91-9876543210"
                  value={phone}
                  onChange={e => { setPhone(e.target.value); setFieldErrors(p => ({ ...p, phone: '' })); }}
                  disabled={isSubmitting}
                />
                {fieldErrors.phone && <p className="text-red-400 text-xs mt-1.5">{fieldErrors.phone}</p>}
              </div>

              {/* Address */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                  <MapPin size={12} className="inline mr-1" /> Address <span className="text-slate-600 font-normal">(optional)</span>
                </label>
                <textarea
                  rows={2}
                  className={`${inputClass('address')} resize-none`}
                  placeholder="123 Main Street, City, State, PIN"
                  value={address}
                  onChange={e => setAddress(e.target.value)}
                  disabled={isSubmitting}
                />
              </div>

              {/* Website */}
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                  <Globe size={12} className="inline mr-1" /> Website <span className="text-slate-600 font-normal">(optional)</span>
                </label>
                <input
                  type="url"
                  className={inputClass('companyWebsite')}
                  placeholder="https://acme.com"
                  value={companyWebsite}
                  onChange={e => setCompanyWebsite(e.target.value)}
                  disabled={isSubmitting}
                />
              </div>

              {/* Industry */}
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                  Industry <span className="text-slate-600 font-normal">(optional)</span>
                </label>
                <input
                  type="text"
                  className={inputClass('industry')}
                  placeholder="e.g. FinTech, Healthcare"
                  value={industry}
                  onChange={e => setIndustry(e.target.value)}
                  disabled={isSubmitting}
                />
              </div>

              {/* Company Size */}
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                  <Users2 size={12} className="inline mr-1" /> Company Size <span className="text-slate-600 font-normal">(optional)</span>
                </label>
                <Dropdown
                  options={COMPANY_SIZE_OPTIONS.map(s => ({ value: s, label: s }))}
                  value={companySize}
                  onChange={setCompanySize}
                  placeholder="Select size..."
                />
              </div>

              {/* Country */}
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                  <Flag size={12} className="inline mr-1" /> Country <span className="text-slate-600 font-normal">(optional)</span>
                </label>
                <input
                  type="text"
                  className={inputClass('country')}
                  placeholder="e.g. India"
                  value={country}
                  onChange={e => setCountry(e.target.value)}
                  disabled={isSubmitting}
                />
              </div>
            </div>

            <div className="flex justify-end items-center mt-4">
              <button
                className="btn btn-primary flex items-center gap-2"
                onClick={handleRegisterClient}
                disabled={isSubmitting}
              >
                {isSubmitting ? <Loader2 className="animate-spin" size={18} /> : <>Create Client & Continue <ArrowRight size={18} /></>}
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 className="mb-1">Initial Project Details</h2>
            <p className="text-muted mb-8">Create the first project for <strong>{clientName || email}</strong>.</p>

            {error && <div className="mb-6 p-4 bg-red-500/10 border border-red-500/30 rounded-2xl text-red-400 text-sm">{error}</div>}

            <div className="flex flex-col gap-5 mb-5">
              {/* Project Name */}
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                  Project Name <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  className={inputClass('projectName')}
                  placeholder="e.g. Q3 Compliance Audit 2024"
                  value={projectName}
                  onChange={e => { setProjectName(e.target.value); setFieldErrors(p => ({ ...p, projectName: '' })); }}
                  disabled={isSubmitting}
                  autoFocus
                />
                {fieldErrors.projectName && <p className="text-red-400 text-xs mt-1.5">{fieldErrors.projectName}</p>}
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                  Description <span className="text-slate-600 font-normal">(optional)</span>
                </label>
                <textarea
                  rows={3}
                  className={`${inputClass('description')} resize-none`}
                  placeholder="Brief description of the project scope..."
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  disabled={isSubmitting}
                />
              </div>

              {/* Pricing Configuration */}
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                  Pricing Configuration
                </label>
                <div className="bg-slate-950/50 border border-white/10 rounded-2xl p-0.5">
                  <Dropdown 
                    options={[
                      { value: '', label: 'Select Pricing Model (Optional / SOW Fallback)' },
                      ...pricingModels.map(m => ({ value: m.id, label: m.name }))
                    ]}
                    value={pricingModelId}
                    onChange={setPricingModelId}
                    placeholder="Select pricing configuration..."
                  />
                </div>
              </div>

              {/* Dates */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                    Start Date <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="date"
                    className={`${inputClass('startDate')} [color-scheme:dark]`}
                    value={startDate}
                    onChange={e => { setStartDate(e.target.value); setFieldErrors(p => ({ ...p, startDate: '' })); }}
                    disabled={isSubmitting}
                  />
                  {fieldErrors.startDate && <p className="text-red-400 text-xs mt-1.5">{fieldErrors.startDate}</p>}
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                    End Date <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="date"
                    className={`${inputClass('endDate')} [color-scheme:dark]`}
                    value={endDate}
                    min={startDate}
                    onChange={e => { setEndDate(e.target.value); setFieldErrors(p => ({ ...p, endDate: '' })); }}
                    disabled={isSubmitting}
                  />
                  {fieldErrors.endDate && <p className="text-red-400 text-xs mt-1.5">{fieldErrors.endDate}</p>}
                </div>
              </div>
            </div>

            <div className="flex justify-between items-center mt-4">
              <button className="btn btn-secondary" onClick={() => setStep(1)} disabled={isSubmitting}>Back</button>
              <button
                className="btn btn-primary flex items-center gap-2"
                onClick={handleRegisterProject}
                disabled={isSubmitting || !projectName || !startDate || !endDate}
              >
                {isSubmitting ? <Loader2 className="animate-spin" size={18} /> : <>Create Project & Start Onboarding <ArrowRight size={18} /></>}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
