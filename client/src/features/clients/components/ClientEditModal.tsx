import React, { useState } from 'react';
import { Users, Mail, Phone, MapPin, Globe, ShieldAlert, Loader2 } from 'lucide-react';
import { ModalScaffold } from '../../../components/ui/Modal';
import { Dropdown } from '../../../components/ui/Dropdown';
import { clientsApi } from '../api/api';
import type { Client } from '../types/types';

interface ClientEditModalProps {
  client: Client;
  onSave: () => void;
  onCancel: () => void;
}

export const ClientEditModal: React.FC<ClientEditModalProps> = ({ client, onSave, onCancel }) => {
  const [name, setName] = useState(client.name || '');
  const [email, setEmail] = useState(client.email || '');
  const [phone, setPhone] = useState(client.phone || '');
  const [address, setAddress] = useState(client.address || '');
  const [website, setWebsite] = useState(client.company_website || '');
  const [industry, setIndustry] = useState(client.industry || '');
  const [companySize, setCompanySize] = useState(client.company_size || 'Solo');
  const [country, setCountry] = useState(client.country || '');
  
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (!email.trim() || !phone.trim()) {
      setError('Email and Phone are required.');
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      await clientsApi.updateClient(client.id, {
        name: name || 'Unnamed Client',
        email,
        phone,
        address,
        company_website: website,
        industry,
        company_size: companySize,
        country
      });
      onSave();
    } catch (err: any) {
      setError(err.message || 'Failed to update client details.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const companySizeOptions = [
    { value: 'Solo', label: 'Solo (1 person)' },
    { value: '2-10', label: '2-10 employees' },
    { value: '11-50', label: '11-50 employees' },
    { value: '51-200', label: '51-200 employees' },
    { value: '200+', label: '200+ employees' }
  ];

  return (
    <ModalScaffold
      title="Edit Client Details"
      description="Update core profile, website, and company size metadata used for legal contract compilations."
      icon={<Users size={24} />}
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
            disabled={!email.trim() || !phone.trim() || isSubmitting}
            onClick={handleSubmit}
            className="flex-1 px-8 py-4 rounded-2xl bg-primary hover:bg-primary/90 text-white font-black transition-all active:scale-95 shadow-2xl shadow-primary/20 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {isSubmitting ? <Loader2 className="animate-spin" size={18} /> : null}
            {isSubmitting ? 'Saving...' : 'Save Profile'}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-5 max-h-[60vh] overflow-y-auto pr-2 no-scrollbar">
        {error && (
          <div className="flex items-center gap-2.5 p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-sm">
            <ShieldAlert size={18} />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-400 ml-1">Client Name</label>
            <input 
              type="text"
              className="w-full bg-slate-950/50 border border-white/10 rounded-2xl px-5 py-3.5 text-white outline-none focus:border-primary/50 transition-all text-sm placeholder:text-slate-600"
              placeholder="e.g. Acme Corp"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-400 ml-1">
              Email Address <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
              <input 
                type="email"
                className="w-full bg-slate-950/50 border border-white/10 rounded-2xl pl-12 pr-5 py-3.5 text-white outline-none focus:border-primary/50 transition-all text-sm placeholder:text-slate-600"
                placeholder="e.g. billing@acme.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-400 ml-1">
              Phone Number <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <Phone className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
              <input 
                type="text"
                className="w-full bg-slate-950/50 border border-white/10 rounded-2xl pl-12 pr-5 py-3.5 text-white outline-none focus:border-primary/50 transition-all text-sm placeholder:text-slate-600"
                placeholder="e.g. +91 98765 43210"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-400 ml-1">Website URL</label>
            <div className="relative">
              <Globe className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
              <input 
                type="url"
                className="w-full bg-slate-950/50 border border-white/10 rounded-2xl pl-12 pr-5 py-3.5 text-white outline-none focus:border-primary/50 transition-all text-sm placeholder:text-slate-600"
                placeholder="e.g. https://acme.com"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-400 ml-1">Industry</label>
            <input 
              type="text"
              className="w-full bg-slate-950/50 border border-white/10 rounded-2xl px-5 py-3.5 text-white outline-none focus:border-primary/50 transition-all text-sm placeholder:text-slate-600"
              placeholder="e.g. FinTech / HealthTech"
              value={industry}
              onChange={(e) => setIndustry(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-400 ml-1">Company Size</label>
            <div className="bg-slate-950/50 border border-white/10 rounded-2xl p-0.5">
              <Dropdown 
                options={companySizeOptions}
                value={companySize}
                onChange={setCompanySize}
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-400 ml-1">Country</label>
            <input 
              type="text"
              className="w-full bg-slate-950/50 border border-white/10 rounded-2xl px-5 py-3.5 text-white outline-none focus:border-primary/50 transition-all text-sm placeholder:text-slate-600"
              placeholder="e.g. India"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
            />
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-bold text-slate-400 ml-1">Corporate Address</label>
          <div className="relative">
            <MapPin className="absolute left-4 top-4 text-slate-500" size={16} />
            <textarea 
              className="w-full bg-slate-950/50 border border-white/10 rounded-2xl pl-12 pr-5 py-3.5 text-white outline-none focus:border-primary/50 transition-all text-sm placeholder:text-slate-600 resize-none font-sans"
              placeholder="Corporate headquarters physical address for contract parties execution..."
              rows={3}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </div>
        </div>
      </div>
    </ModalScaffold>
  );
};
