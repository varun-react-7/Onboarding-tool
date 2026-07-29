import React, { useState, useEffect } from 'react';
import { Building2, Mail, Phone, MapPin, Globe, User, Bot, Save, Loader2 } from 'lucide-react';
import { api } from '../../../lib/api';
import { Dropdown } from '../../../components/ui/Dropdown';
import { useModal } from '../../../components/ui/Modal';
import type { CompanyConfig, Agent } from '../../../types';

interface CompanyProfilePanelProps {
  config: CompanyConfig;
  onUpdate: (updates: Partial<CompanyConfig>) => Promise<any>;
  saving: boolean;
}

export const CompanyProfilePanel: React.FC<CompanyProfilePanelProps> = ({ config, onUpdate, saving }) => {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loadingAgents, setLoadingAgents] = useState(false);
  const { alert: showAlert } = useModal();

  const [formData, setFormData] = useState<CompanyConfig>({
    contract_company_name: '',
    contract_company_email: '',
    contract_company_phone: '',
    contract_company_address: '',
    contract_company_website: '',
    contract_ceo_name: '',
    active_contract_agent_id: '',
  });

  useEffect(() => {
    if (config) {
      setFormData({
        contract_company_name: config.contract_company_name || '',
        contract_company_email: config.contract_company_email || '',
        contract_company_phone: config.contract_company_phone || '',
        contract_company_address: config.contract_company_address || '',
        contract_company_website: config.contract_company_website || '',
        contract_ceo_name: config.contract_ceo_name || '',
        active_contract_agent_id: config.active_contract_agent_id || '',
      });
    }
  }, [config]);

  useEffect(() => {
    const fetchAgents = async () => {
      setLoadingAgents(true);
      try {
        const data = await api.get<Agent[]>('/agents/');
        setAgents(data);
      } catch (err: any) {
        console.error('Failed to fetch agents', err);
      } finally {
        setLoadingAgents(false);
      }
    };
    fetchAgents();
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleAgentChange = (value: string) => {
    setFormData((prev) => ({
      ...prev,
      active_contract_agent_id: value,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await onUpdate(formData);
      showAlert({
        title: 'Success',
        message: 'Company profile updated successfully.',
        variant: 'success',
      });
    } catch (err: any) {
      showAlert({
        title: 'Error',
        message: err.message || 'Failed to update company profile.',
        variant: 'error',
      });
    }
  };

  const agentOptions = agents.map((a) => ({
    value: a.id,
    label: `${a.name} (${a.model})`,
  }));

  return (
    <form onSubmit={handleSubmit} className="glass card p-7 flex flex-col gap-6 animate-fade-in">
      <div className="flex items-center gap-2.5 pb-4 border-b border-white/[0.06]">
        <div className="p-2 bg-primary/10 rounded-lg text-primary">
          <Building2 size={18} />
        </div>
        <div>
          <div className="font-bold text-sm">Company Profile</div>
          <div className="text-xs text-slate-500">Corporate identity snapshot used on every contract</div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div>
          <label className="block text-[0.7rem] font-bold text-slate-500 uppercase tracking-widest mb-2">
            Company Name
          </label>
          <div className="relative">
            <Building2 className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
            <input
              type="text"
              name="contract_company_name"
              value={formData.contract_company_name}
              onChange={handleChange}
              placeholder="e.g. Antigravity Corp"
              className="w-full py-3 pl-12 pr-4 rounded-xl box-border bg-white/[0.04] border border-white/[0.08] text-slate-200 text-sm focus:border-primary/40 focus:bg-white/[0.06] outline-none transition-all duration-200"
              required
            />
          </div>
        </div>

        <div>
          <label className="block text-[0.7rem] font-bold text-slate-500 uppercase tracking-widest mb-2">
            Company Email
          </label>
          <div className="relative">
            <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
            <input
              type="email"
              name="contract_company_email"
              value={formData.contract_company_email}
              onChange={handleChange}
              placeholder="e.g. contact@antigravity.com"
              className="w-full py-3 pl-12 pr-4 rounded-xl box-border bg-white/[0.04] border border-white/[0.08] text-slate-200 text-sm focus:border-primary/40 focus:bg-white/[0.06] outline-none transition-all duration-200"
              required
            />
          </div>
        </div>

        <div>
          <label className="block text-[0.7rem] font-bold text-slate-500 uppercase tracking-widest mb-2">
            Company Phone
          </label>
          <div className="relative">
            <Phone className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
            <input
              type="text"
              name="contract_company_phone"
              value={formData.contract_company_phone}
              onChange={handleChange}
              placeholder="e.g. +91 98765 43210"
              className="w-full py-3 pl-12 pr-4 rounded-xl box-border bg-white/[0.04] border border-white/[0.08] text-slate-200 text-sm focus:border-primary/40 focus:bg-white/[0.06] outline-none transition-all duration-200"
              required
            />
          </div>
        </div>

        <div>
          <label className="block text-[0.7rem] font-bold text-slate-500 uppercase tracking-widest mb-2">
            Company Website (Optional)
          </label>
          <div className="relative">
            <Globe className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
            <input
              type="url"
              name="contract_company_website"
              value={formData.contract_company_website}
              onChange={handleChange}
              placeholder="e.g. https://antigravity.com"
              className="w-full py-3 pl-12 pr-4 rounded-xl box-border bg-white/[0.04] border border-white/[0.08] text-slate-200 text-sm focus:border-primary/40 focus:bg-white/[0.06] outline-none transition-all duration-200"
            />
          </div>
        </div>

        <div>
          <label className="block text-[0.7rem] font-bold text-slate-500 uppercase tracking-widest mb-2">
            CEO Name / Authorized Signatory
          </label>
          <div className="relative">
            <User className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
            <input
              type="text"
              name="contract_ceo_name"
              value={formData.contract_ceo_name}
              onChange={handleChange}
              placeholder="e.g. John Doe"
              className="w-full py-3 pl-12 pr-4 rounded-xl box-border bg-white/[0.04] border border-white/[0.08] text-slate-200 text-sm focus:border-primary/40 focus:bg-white/[0.06] outline-none transition-all duration-200"
              required
            />
          </div>
        </div>

        <div>
          <label className="block text-[0.7rem] font-bold text-slate-500 uppercase tracking-widest mb-2">
            Contract AI Agent
          </label>
          <div className="relative flex items-center bg-white/[0.04] border border-white/[0.08] rounded-xl px-2 py-0.5 box-border">
            <Bot className="text-slate-500 shrink-0 ml-2 mr-2" size={16} />
            <div className="flex-1 min-w-0">
              <Dropdown
                options={agentOptions}
                value={formData.active_contract_agent_id || ''}
                onChange={handleAgentChange}
                placeholder={loadingAgents ? 'Loading Agents...' : 'Select Contract Agent'}
              />
            </div>
          </div>
        </div>

        <div className="md:col-span-2">
          <label className="block text-[0.7rem] font-bold text-slate-500 uppercase tracking-widest mb-2">
            Company Address
          </label>
          <div className="relative">
            <MapPin className="absolute left-4 top-4 text-slate-500" size={16} />
            <textarea
              name="contract_company_address"
              value={formData.contract_company_address}
              onChange={handleChange}
              placeholder="Full physical address for billing and contract legal execution block..."
              rows={3}
              className="w-full py-3 pl-12 pr-4 rounded-xl box-border bg-white/[0.04] border border-white/[0.08] text-slate-200 text-sm focus:border-primary/40 focus:bg-white/[0.06] outline-none resize-none transition-all duration-200 font-sans"
              required
            />
          </div>
        </div>
      </div>

      <div className="flex justify-end pt-2 border-t border-white/[0.04]">
        <button
          type="submit"
          className="btn btn-primary flex items-center gap-2"
          disabled={saving}
        >
          {saving ? <Loader2 className="animate-spin" size={16} /> : <Save size={16} />}
          {saving ? 'Saving...' : 'Save Profile'}
        </button>
      </div>
    </form>
  );
};
