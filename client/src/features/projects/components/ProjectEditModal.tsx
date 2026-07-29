import React, { useState } from 'react';
import { Briefcase, Calendar, ShieldAlert, Loader2 } from 'lucide-react';
import { ModalScaffold } from '../../../components/ui/Modal';
import { Dropdown } from '../../../components/ui/Dropdown';
import { projectsApi } from '../api/api';
import type { Project } from '../types/types';

interface PricingModel {
  id: string;
  name: string;
}

interface ProjectEditModalProps {
  project: Project;
  pricingModels: PricingModel[];
  onSave: () => void;
  onCancel: () => void;
}

export const ProjectEditModal: React.FC<ProjectEditModalProps> = ({ project, pricingModels = [], onSave, onCancel }) => {
  const [name, setName] = useState(project.name || '');
  const [description, setDescription] = useState(project.description || '');
  const [startDate, setStartDate] = useState(project.start_date || '');
  const [endDate, setEndDate] = useState(project.end_date || '');
  const [pricingModelId, setPricingModelId] = useState(project.pricing_model_id || '');
  
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (!name.trim() || !startDate || !endDate) {
      setError('Project Name, Start Date, and End Date are required.');
      return;
    }
    
    if (new Date(endDate) < new Date(startDate)) {
      setError('End Date cannot be before the Start Date.');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      await projectsApi.updateProject(project.id, {
        name,
        description,
        start_date: startDate,
        end_date: endDate,
        status: project.status,
        pricing_model_id: pricingModelId || null
      });
      onSave();
    } catch (err: any) {
      setError(err.message || 'Failed to update project details.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalScaffold
      title="Edit Project Details"
      description="Update project name, timeline dates, and description details."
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
            disabled={!name.trim() || !startDate || !endDate || isSubmitting}
            onClick={handleSubmit}
            className="flex-1 px-8 py-4 rounded-2xl bg-primary hover:bg-primary/90 text-white font-black transition-all active:scale-95 shadow-2xl shadow-primary/20 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {isSubmitting ? <Loader2 className="animate-spin" size={18} /> : null}
            {isSubmitting ? 'Saving...' : 'Save Changes'}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {error && (
          <div className="flex items-center gap-2.5 p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-sm">
            <ShieldAlert size={18} />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-2">
          <label className="text-xs font-bold text-slate-400 ml-1">
            Project Name <span className="text-rose-500">*</span>
          </label>
          <input 
            type="text"
            className="w-full bg-slate-950/50 border border-white/10 rounded-2xl px-5 py-3.5 text-white outline-none focus:border-primary/50 transition-all text-sm placeholder:text-slate-600"
            placeholder="e.g. Enterprise Onboarding 2024"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-400 ml-1">
              Start Date <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <Calendar className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" size={16} />
              <input 
                type="date"
                className="w-full bg-slate-950/50 border border-white/10 rounded-2xl pl-12 pr-5 py-3.5 text-white outline-none focus:border-primary/50 transition-all text-sm placeholder:text-slate-600 block"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-400 ml-1">
              End Date <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <Calendar className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" size={16} />
              <input 
                type="date"
                className="w-full bg-slate-950/50 border border-white/10 rounded-2xl pl-12 pr-5 py-3.5 text-white outline-none focus:border-primary/50 transition-all text-sm placeholder:text-slate-600 block"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                required
              />
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-bold text-slate-400 ml-1">Pricing Configuration</label>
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

        <div className="space-y-2">
          <label className="text-xs font-bold text-slate-400 ml-1">Project Description</label>
          <textarea 
            className="w-full bg-slate-950/50 border border-white/10 rounded-2xl px-5 py-3.5 text-white outline-none focus:border-primary/50 transition-all text-sm placeholder:text-slate-600 resize-none font-sans"
            placeholder="Add comprehensive project details..."
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
      </div>
    </ModalScaffold>
  );
};
