import React, { useState } from 'react';
import { Briefcase, Users, Calendar, FileText } from 'lucide-react';
import { ModalScaffold } from '../../../components/ui/Modal';
import { Dropdown } from '../../../components/ui/Dropdown';

interface Client {
  id: string;
  name: string;
}

interface PricingModel {
  id: string;
  name: string;
}

interface ProjectCreationModalProps {
  clients: Client[];
  pricingModels: PricingModel[];
  initialClientId?: string;
  onConfirm: (name: string, clientId: string, description: string, startDate: string, endDate: string, pricingModelId: string) => Promise<void>;
  onCancel: () => void;
}

export const ProjectCreationModal: React.FC<ProjectCreationModalProps> = ({ 
  clients, 
  pricingModels = [],
  initialClientId, 
  onConfirm, 
  onCancel 
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedClientId, setSelectedClientId] = useState(initialClientId || clients[0]?.id || '');
  const [selectedPricingModelId, setSelectedPricingModelId] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (!name.trim() || !selectedClientId || !startDate || !endDate) return;
    
    if (new Date(endDate) < new Date(startDate)) {
      setError('End Date cannot be before the Start Date.');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      await onConfirm(name, selectedClientId, description, startDate, endDate, selectedPricingModelId);
    } catch (err: any) {
      setError(err.message || 'Failed to create project.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const clientOptions = clients.map(c => ({
    value: c.id,
    label: c.name
  }));

  const isFormInvalid = !name.trim() || !selectedClientId || !startDate || !endDate;

  return (
    <ModalScaffold
      title="Create New Project"
      description="Initialize a new project to start generating AI artifacts and managing documents."
      icon={<Briefcase size={24} />}
      actions={
        <>
          <button 
            onClick={onCancel} 
            className="flex-1 px-8 py-4 rounded-2xl bg-white/5 text-white font-bold hover:bg-white/10 transition-all active:scale-95 border border-white/10"
            disabled={isSubmitting}
          >
            Cancel
          </button>
          <button
            disabled={isFormInvalid || isSubmitting}
            onClick={handleSubmit}
            className="flex-1 px-8 py-4 rounded-2xl bg-primary hover:bg-primary/90 text-white font-black transition-all active:scale-95 shadow-2xl shadow-primary/20 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {isSubmitting ? 'Creating...' : 'Create Project'}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-5 max-h-[60vh] overflow-y-auto pr-1 no-scrollbar">
        {error && (
          <div className="flex items-center gap-2.5 p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-sm">
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-2">
          <label className="text-xs font-bold text-slate-400 ml-1">Project Name <span className="text-rose-500">*</span></label>
          <input 
            autoFocus
            type="text"
            className="w-full bg-slate-950/50 border border-white/10 rounded-2xl px-5 py-3.5 text-white text-sm outline-none focus:border-primary/50 transition-all placeholder:text-slate-600 shadow-inner"
            placeholder="e.g. Enterprise Onboarding 2024"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-400 ml-1">Start Date <span className="text-rose-500">*</span></label>
            <div className="relative">
              <Calendar className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" size={16} />
              <input 
                type="date"
                className="w-full bg-slate-950/50 border border-white/10 rounded-2xl pl-12 pr-5 py-3.5 text-white text-sm outline-none focus:border-primary/50 transition-all placeholder:text-slate-600 block"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-400 ml-1">End Date <span className="text-rose-500">*</span></label>
            <div className="relative">
              <Calendar className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" size={16} />
              <input 
                type="date"
                className="w-full bg-slate-950/50 border border-white/10 rounded-2xl pl-12 pr-5 py-3.5 text-white text-sm outline-none focus:border-primary/50 transition-all placeholder:text-slate-600 block"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                required
              />
            </div>
          </div>
        </div>

        {!initialClientId && clients.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between ml-1">
              <label className="text-xs font-bold text-slate-400">Assign to Client</label>
              <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider font-bold text-primary/50">
                <Users size={12} /> {clients.length} Registered
              </div>
            </div>
            <div className="bg-slate-950/50 border border-white/10 rounded-2xl p-0.5">
              <Dropdown 
                options={clientOptions}
                value={selectedClientId}
                onChange={setSelectedClientId}
                placeholder="Select a client..."
              />
            </div>
          </div>
        )}

        <div className="space-y-2">
          <label className="text-xs font-bold text-slate-400 ml-1">Pricing Configuration</label>
          <div className="bg-slate-950/50 border border-white/10 rounded-2xl p-0.5">
            <Dropdown 
              options={[
                { value: '', label: 'Select Pricing Model (Optional / SOW Fallback)' },
                ...pricingModels.map(m => ({ value: m.id, label: m.name }))
              ]}
              value={selectedPricingModelId}
              onChange={setSelectedPricingModelId}
              placeholder="Select pricing configuration..."
            />
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-bold text-slate-400 ml-1">Project Description</label>
          <div className="relative">
            <FileText className="absolute left-4 top-4 text-slate-500" size={16} />
            <textarea 
              className="w-full bg-slate-950/50 border border-white/10 rounded-2xl pl-12 pr-5 py-3.5 text-white text-sm outline-none focus:border-primary/50 transition-all placeholder:text-slate-600 resize-none font-sans"
              placeholder="e.g. Acme Corp Enterprise cloud infrastructure onboarding scope..."
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
        </div>
      </div>
    </ModalScaffold>
  );
};
