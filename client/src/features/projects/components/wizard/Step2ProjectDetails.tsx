import { useState, useEffect } from 'react';
import { ArrowRight, Loader2, Calendar } from 'lucide-react';
import { projectsApi } from '../../api/api';
import { pricingApi } from '../../../pricing-configuration/api/api';
import { Dropdown } from '../../../../components/ui/Dropdown';

interface PricingModel {
  id: string;
  name: string;
}

interface Step2Props {
  clientId: string;
  clientName: string;
  onSuccess: (projectId: string, projectName: string) => void;
  onBack: () => void;
}

export const Step2ProjectDetails: React.FC<Step2Props> = ({ clientId, clientName, onSuccess, onBack }) => {
  const [projectName, setProjectName] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [pricingModelId, setPricingModelId] = useState('');
  const [pricingModels, setPricingModels] = useState<PricingModel[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    pricingApi.getPricingModels()
      .then((models: any) => setPricingModels(Array.isArray(models) ? models : models?.data ?? []))
      .catch(() => setPricingModels([]));
  }, []);

  const handleRegisterProject = async () => {
    if (!projectName.trim()) {
      setError('Please enter a project name');
      return;
    }
    if (!startDate || !endDate) {
      setError('Please select both start and end dates');
      return;
    }
    if (new Date(endDate) < new Date(startDate)) {
      setError('End date cannot be before start date');
      return;
    }

    setIsSubmitting(true);
    setError('');

    try {
      const result = await projectsApi.createProject({
        client_id: clientId,
        name: projectName,
        description: description || undefined,
        start_date: startDate,
        end_date: endDate,
        pricing_model_id: pricingModelId || undefined,
      });
      onSuccess(result.data.id, projectName);
    } catch (err: any) {
      setError(err.message || 'An error occurred');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="glass glass-panel animate-fade-in w-full max-w-[600px]">
      <h2 className="mb-2">Initial Project Details</h2>
      <p className="text-muted mb-8">Create the first project for <strong>{clientName}</strong>.</p>

      {/* Project Name */}
      <div className="mb-6">
        <label>PROJECT NAME <span className="text-[var(--danger)]">*</span></label>
        <input
          type="text"
          placeholder="e.g. Q3 Compliance Audit 2024"
          value={projectName}
          onChange={(e) => { setProjectName(e.target.value); setError(''); }}
          disabled={isSubmitting}
          autoFocus
        />
      </div>

      {/* Description */}
      <div className="mb-6">
        <label>DESCRIPTION <span className="text-[var(--text-muted)] font-normal text-xs">(OPTIONAL)</span></label>
        <textarea
          placeholder="Brief description of the project scope..."
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          disabled={isSubmitting}
          rows={3}
          style={{
            width: '100%',
            background: 'var(--input-bg, rgba(255,255,255,0.05))',
            border: '1px solid var(--border)',
            borderRadius: '8px',
            padding: '12px 16px',
            color: 'var(--text)',
            resize: 'none',
            fontFamily: 'inherit',
            fontSize: '0.9rem',
            outline: 'none',
          }}
        />
      </div>

      {/* Dates */}
      <div className="grid grid-cols-2 gap-4 mb-6">
        <div>
          <label>START DATE <span className="text-[var(--danger)]">*</span></label>
          <div className="relative">
            <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" size={15} />
            <input
              type="date"
              value={startDate}
              onChange={(e) => { setStartDate(e.target.value); setError(''); }}
              disabled={isSubmitting}
              style={{ paddingLeft: '2.25rem' }}
            />
          </div>
        </div>
        <div>
          <label>END DATE <span className="text-[var(--danger)]">*</span></label>
          <div className="relative">
            <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" size={15} />
            <input
              type="date"
              value={endDate}
              onChange={(e) => { setEndDate(e.target.value); setError(''); }}
              disabled={isSubmitting}
              style={{ paddingLeft: '2.25rem' }}
            />
          </div>
        </div>
      </div>

      {/* Pricing Model */}
      <div className="mb-8">
        <label>PRICING MODEL <span className="text-[var(--text-muted)] font-normal text-xs">(OPTIONAL)</span></label>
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

      {error && <p className="text-[var(--danger)] text-[0.8rem] mb-4">{error}</p>}

      <div className="flex justify-between items-center">
        <button className="btn btn-secondary" onClick={onBack} disabled={isSubmitting}>Back</button>
        <button
          className="btn btn-primary"
          onClick={handleRegisterProject}
          disabled={isSubmitting}
        >
          {isSubmitting ? <Loader2 className="animate-spin" size={18} /> : 'Create Project & Start Onboarding'}
          {!isSubmitting && <ArrowRight size={18} className="ml-2" />}
        </button>
      </div>
    </div>
  );
};
