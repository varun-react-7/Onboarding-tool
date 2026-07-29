import { useState, useEffect } from 'react';
import { Save, Zap, Loader2, Info, Database, Brain, Filter, MessageSquare } from 'lucide-react';
import { projectsApi } from '../api/api';
import { Dropdown } from '../../../components/ui/Dropdown';
import { useModal } from '../../../components/ui/Modal';
import type { Agent } from '../../../types'; 

export const GenerationConfigView = () => {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [activeEmbeddingAgentId, setActiveEmbeddingAgentId] = useState<string>('');
  const [activeExtractionAgentId, setActiveExtractionAgentId] = useState<string>('');
  const [activeNavigationAgentId, setActiveNavigationAgentId] = useState<string>('');
  const [activeIndexingAgentId, setActiveIndexingAgentId] = useState<string>('');
  const [activeCriticAgentId, setActiveCriticAgentId] = useState<string>('');
  const [activeCategorizationAgentId, setActiveCategorizationAgentId] = useState<string>('');
  const [activeImpactAnalysisAgentId, setActiveImpactAnalysisAgentId] = useState<string>('');
  const [activeInputDetectionAgentId, setActiveInputDetectionAgentId] = useState<string>('');
  const [extractionPrompt, setExtractionPrompt] = useState<string>('');
  const [categorizationPrompt, setCategorizationPrompt] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const { alert: showAlert } = useModal();

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [agentData, settings, prompts] = await Promise.all([
          projectsApi.getAgents(),
          projectsApi.getSystemSettings(),
          projectsApi.getSystemPrompts()
        ]);
        
        setAgents(agentData);
        
        const getVal = (key: string) => settings.find((s: any) => s.key === key)?.value;
        setActiveEmbeddingAgentId(getVal('active_embedding_agent_id') || '');
        setActiveExtractionAgentId(getVal('active_extraction_agent_id') || '');
        setActiveNavigationAgentId(getVal('active_navigation_agent_id') || '');
        setActiveIndexingAgentId(getVal('active_indexing_agent_id') || '');
        setActiveCriticAgentId(getVal('active_critic_agent_id') || '');
        setActiveCategorizationAgentId(getVal('active_categorization_agent_id') || '');
        setActiveImpactAnalysisAgentId(getVal('active_impact_analysis_agent_id') || '');
        setActiveInputDetectionAgentId(getVal('active_input_detection_agent_id') || '');
        setExtractionPrompt(getVal('extraction_prompt') || '');
        
        const catPromptObj = prompts.find(p => p.purpose === 'transcript_categorization');
        setCategorizationPrompt(catPromptObj?.prompt || '');

      } catch (error) {
        console.error('Failed to fetch config data', error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      const settingsToSave = [
        { key: 'active_embedding_agent_id', value: activeEmbeddingAgentId },
        { key: 'active_extraction_agent_id', value: activeExtractionAgentId },
        { key: 'active_navigation_agent_id', value: activeNavigationAgentId },
        { key: 'active_indexing_agent_id', value: activeIndexingAgentId },
        { key: 'active_critic_agent_id', value: activeCriticAgentId },
        { key: 'active_categorization_agent_id', value: activeCategorizationAgentId },
        { key: 'active_impact_analysis_agent_id', value: activeImpactAnalysisAgentId },
        { key: 'active_input_detection_agent_id', value: activeInputDetectionAgentId },
        { key: 'extraction_prompt', value: extractionPrompt },
      ];

      // Save Settings
      await Promise.all(settingsToSave.map(setting => 
        projectsApi.updateSystemSettings(setting)
      ));

      // Update Categorization Prompt
      const prompts = await projectsApi.getSystemPrompts();
      const catPromptObj = prompts.find(p => p.purpose === 'transcript_categorization');
      
      if (catPromptObj?.id) {
        await projectsApi.updateSystemPrompt(catPromptObj.id, {
          prompt: categorizationPrompt
        });
      }

      showAlert({ title: 'Success', message: 'Intelligence settings saved!', variant: 'success' });
    } catch (error: any) {
      showAlert({ title: 'Error', message: error.message || 'Failed to save settings.', variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="flex justify-center p-10"><Loader2 className="animate-spin text-primary" size={48} /></div>;

  const agentOptions = agents.map(a => ({ value: a.id, label: `${a.name} (${a.model})` }));

  const AgentRow = ({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder: string }) => (
    <div>
      <label className="block text-[0.7rem] font-bold text-slate-500 uppercase tracking-widest mb-2">
        {label}
      </label>
      <div className="rounded-xl bg-white/[0.04] p-[2px]">
        <Dropdown options={agentOptions} value={value} onChange={onChange} placeholder={placeholder} />
      </div>
    </div>
  );

  return (
    <div className="container animate-fade-in">
      {/* Header */}
      <div className="flex justify-between items-center mb-8 flex-wrap gap-4">
        <div>
          <h1 className="flex items-center gap-3 m-0 mb-1.5">
            <Zap className="text-primary" size={28} /> Intelligence Config
          </h1>
          <p className="text-muted m-0 text-sm">Assign AI agents to each pipeline role for RAG, indexing, and extraction.</p>
        </div>
        <button onClick={handleSave} className="btn btn-primary flex items-center gap-2 whitespace-nowrap" disabled={saving}>
          {saving ? <Loader2 className="animate-spin" size={16} /> : <Save size={16} />}
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>

      {/* 2-Column Layout */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,480px),1fr))] gap-6 items-start">

        {/* LEFT — Primary Pipeline */}
        <div className="flex flex-col gap-6">
          <div className="glass card overflow-visible p-7 flex flex-col gap-6 z-20">
            <div className="flex items-center gap-[0.6rem] pb-4">
              <div className="p-2 bg-primary/10 rounded-lg text-primary">
                <Database size={18} />
              </div>
              <div>
                <div className="font-bold text-[0.95rem]">Hierarchical RAG Pipeline</div>
                <div className="text-xs text-slate-500">Indexing · Navigation · Critic</div>
              </div>
            </div>

            <AgentRow label="Indexing Agent (Summarization)" value={activeIndexingAgentId} onChange={setActiveIndexingAgentId} placeholder="Select Indexing Agent" />
            <AgentRow label="Navigation Agent (Reasoning)" value={activeNavigationAgentId} onChange={setActiveNavigationAgentId} placeholder="Select Navigation Agent" />
            <AgentRow label="Critic Agent (Consistency Audit)" value={activeCriticAgentId} onChange={setActiveCriticAgentId} placeholder="Select Critic Agent" />

            <div className="flex gap-3 p-4 bg-primary/5 rounded-xl">
              <Info size={16} className="text-primary shrink-0 mt-0.5" />
              <p className="text-[0.8rem] text-slate-500 m-0 leading-relaxed">
                The <strong className="text-slate-400">Critic Agent</strong> runs a consistency audit loop. Use high-reasoning models like <strong className="text-slate-400">GPT-4o</strong> or <strong className="text-slate-400">Claude 3.5 Sonnet</strong> for best results.
              </p>
            </div>
            
            <AgentRow label="Legacy Embedding Agent" value={activeEmbeddingAgentId} onChange={setActiveEmbeddingAgentId} placeholder="Select Embedding Agent" />
          </div>

          {/* Transcript Categorization Section */}
          <div className="glass card overflow-visible p-7 flex flex-col gap-6 z-10">
            <div className="flex items-center gap-[0.6rem] pb-4">
              <div className="p-2 bg-emerald-500/10 rounded-lg text-emerald-500">
                <MessageSquare size={18} />
              </div>
              <div>
                <div className="font-bold text-[0.95rem]">Transcript Analysis</div>
                <div className="text-xs text-slate-500">Categorization · Call Type Detection</div>
              </div>
            </div>

            <AgentRow label="Categorization Agent" value={activeCategorizationAgentId} onChange={setActiveCategorizationAgentId} placeholder="Select Categorization Agent" />
            <AgentRow label="Impact Analysis Agent" value={activeImpactAnalysisAgentId} onChange={setActiveImpactAnalysisAgentId} placeholder="Select Impact Analysis Agent" />
            <AgentRow label="Input Detection Agent" value={activeInputDetectionAgentId} onChange={setActiveInputDetectionAgentId} placeholder="Select Input Detection Agent" />
            
            <div>
              <label className="block text-[0.7rem] font-bold text-slate-500 uppercase tracking-widest mb-2">
                Categorization Prompt
              </label>
              <textarea
                value={categorizationPrompt}
                onChange={e => setCategorizationPrompt(e.target.value)}
                rows={6}
                className="w-full bg-white/[0.04] border border-white/[0.08] rounded-xl p-4 text-slate-300 text-[0.85rem] leading-[1.7] resize-y outline-none font-inherit box-border focus:border-primary/30 transition-colors custom-scrollbar"
              />
            </div>
          </div>
        </div>

        {/* RIGHT — Extraction / Filtering */}
        <div className="glass card overflow-visible p-7 flex flex-col gap-6 z-10">
          <div className="flex items-center gap-[0.6rem] pb-4">
            <div className="p-2 bg-amber-500/10 rounded-lg text-amber-500">
              <Filter size={18} />
            </div>
            <div>
              <div className="font-bold text-[0.95rem]">Content Pre-Processing</div>
              <div className="text-xs text-slate-500">Extraction Agent · Filtering Prompt</div>
            </div>
          </div>

          <AgentRow label="Extraction Agent" value={activeExtractionAgentId} onChange={setActiveExtractionAgentId} placeholder="Select Extraction Agent" />

          <div>
            <label className="block text-[0.7rem] font-bold text-slate-500 uppercase tracking-widest mb-2">
              System Filtering Prompt
            </label>
            <textarea
              value={extractionPrompt}
              onChange={e => setExtractionPrompt(e.target.value)}
              rows={10}
              className="w-full bg-white/[0.04] border border-white/[0.08] rounded-xl p-4 text-slate-300 text-[0.85rem] leading-[1.7] resize-y outline-none font-inherit box-border focus:border-primary/30 transition-colors custom-scrollbar"
              placeholder="Enter the system prompt for extraction..."
            />
            <p className="text-[0.75rem] text-slate-500 mt-2 mb-0">
              The uploaded document content will be appended to this prompt automatically.
            </p>
          </div>

          <div className="flex gap-3 p-4 bg-amber-500/5 rounded-xl border border-amber-500/15">
            <Brain size={16} className="text-amber-500 shrink-0 mt-0.5" />
            <p className="text-[0.8rem] text-slate-500 m-0 leading-relaxed">
              The extraction agent filters noise (signatures, disclaimers) and distills core requirements before they enter the RAG pipeline.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
