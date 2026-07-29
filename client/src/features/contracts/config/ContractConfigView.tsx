import React, { useState } from 'react';
import { PageHeader } from '../../../components/layout/PageHeader';
import { Settings, Building2, PenTool, BookOpen, DollarSign, Loader2, Paperclip } from 'lucide-react';
import { CompanyProfilePanel } from './CompanyProfilePanel';
import { LogoUploadPanel } from './LogoUploadPanel';
import { CeoSignaturePanel } from './CeoSignaturePanel';
import { ClauseLibraryPanel } from './ClauseLibraryPanel';
import { PricingModelsPanel } from '../../pricing-configuration/components/PricingModelsPanel';
import { LetterheadUploadPanel } from './LetterheadUploadPanel';
import { useContractConfig } from '../hooks/useContractConfig';

export const ContractConfigView: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'profile' | 'signature' | 'clauses' | 'pricing' | 'letterhead'>('profile');
  const { 
    config, 
    loading, 
    saving, 
    error, 
    updateConfig, 
    generateSignature, 
    getSignaturePreview,
    getLogoPreview
  } = useContractConfig();

  const handleUpdateConfig = async (updates: any) => {
    return await updateConfig(updates);
  };

  const tabs = [
    {
      id: 'profile' as const,
      label: 'Company Profile',
      icon: <Building2 size={16} />,
      component: (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <CompanyProfilePanel 
              config={config} 
              onUpdate={handleUpdateConfig} 
              saving={saving} 
            />
          </div>
          <div className="lg:col-span-1">
            <LogoUploadPanel getLogoPreview={getLogoPreview} />
          </div>
        </div>
      )
    },
    {
      id: 'signature' as const,
      label: 'CEO Signature',
      icon: <PenTool size={16} />,
      component: (
        <CeoSignaturePanel 
          ceoName={config.contract_ceo_name || ''} 
          generateSignature={generateSignature} 
          getSignaturePreview={getSignaturePreview} 
        />
      )
    },
    {
      id: 'clauses' as const,
      label: 'Clause Library',
      icon: <BookOpen size={16} />,
      component: <ClauseLibraryPanel />
    },
    {
      id: 'pricing' as const,
      label: 'Pricing Models',
      icon: <DollarSign size={16} />,
      component: <PricingModelsPanel />
    },
    {
      id: 'letterhead' as const,
      label: 'Letterhead',
      icon: <Paperclip size={16} />,
      component: <LetterheadUploadPanel />
    }
  ];

  const currentTab = tabs.find(t => t.id === activeTab);

  if (loading) {
    return (
      <div className="flex justify-center items-center min-h-[60vh]">
        <Loader2 className="animate-spin text-primary" size={48} />
      </div>
    );
  }

  return (
    <div className="container animate-fade-in">
      <PageHeader 
        title="Contract Master Configuration"
        description="Establish corporate identities, default legal clauses, CEO signatures, and pricing rules used by AI contract compiler wizards."
        icon={<Settings />}
      />

      {error && (
        <div className="mb-6 p-4 bg-red-500/10 border border-red-500/20 rounded-2xl text-red-400 text-sm">
          {error}
        </div>
      )}

      {/* Glassmorphic Tabs Navigation */}
      <div className="flex gap-2.5 p-1.5 mb-8 rounded-2xl bg-white/[0.02] border border-white/[0.06] backdrop-blur-md max-w-fit flex-wrap">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-5 py-3 rounded-xl text-xs font-bold transition-all duration-300 outline-none border-none cursor-pointer select-none ${
                isActive 
                  ? 'bg-primary text-white shadow-lg shadow-primary/20 scale-[1.02]' 
                  : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Component Render */}
      <div className="min-h-[400px]">
        {currentTab?.component}
      </div>
    </div>
  );
};
