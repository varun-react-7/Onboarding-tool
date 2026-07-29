import React, { useState, useEffect } from 'react';
import { Key, Bot, Settings, Save, CheckCircle2 } from 'lucide-react';
import { Dropdown } from '../../../components/ui/Dropdown';
import { authApi } from '../api/api';
import type { Agent } from '../types/types';

export const ConfigPanel: React.FC = () => {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [openAIKey, setOpenAIKey] = useState('');
  const [anthropicKey, setAnthropicKey] = useState('');
  const [selectedAgentId, setSelectedAgentId] = useState('');
  const [middleProcessReq, setMiddleProcessReq] = useState('');
  const [loading, setLoading] = useState(true);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const data = await authApi.getAgents();
        setAgents(data);
        if (data.length > 0) setSelectedAgentId(data[0].id);
      } catch (error) {
        console.error("Failed to fetch config data", error);
      } finally {
        setLoading(false);
      }
    };
    
    fetchData();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(true);
    // Note: In a real app, you would POST this to a /config endpoint
    setTimeout(() => setSaved(false), 3000);
  };

  if (loading) return null;

  return (
    <div className="glass glass-panel animate-fade-in max-w-2xl mx-auto my-8">
      <div className="flex items-center gap-3 mb-6">
        <div className="bg-primary p-2 rounded-lg flex items-center justify-center">
          <Settings size={24} className="text-white" />
        </div>
        <h2 className="m-0 text-xl font-bold text-white">System Configuration</h2>
      </div>

      <form onSubmit={handleSave} className="flex-col gap-6">
        <div className="glass p-5 rounded-xl border border-surface-border">
          <h3 className="flex items-center gap-2 text-lg mb-4 text-primary font-semibold">
            <Key size={18} /> API Keys
          </h3>
          
          <div className="flex-col gap-4">
            <div>
              <label htmlFor="openai">OpenAI API Key</label>
              <input id="openai" type="password" placeholder="sk-..." value={openAIKey} onChange={e => setOpenAIKey(e.target.value)} />
            </div>
            <div>
              <label htmlFor="anthropic">Anthropic API Key</label>
              <input id="anthropic" type="password" placeholder="sk-ant-..." value={anthropicKey} onChange={e => setAnthropicKey(e.target.value)} />
            </div>
          </div>
        </div>

        <div className="glass p-5 rounded-xl border border-surface-border">
          <h3 className="flex items-center gap-2 text-lg mb-4 text-sky-400 font-semibold">
            <Bot size={18} /> Default AI Agent
          </h3>
          
          <div>
            <label htmlFor="model">Preferred Global Agent</label>
            <Dropdown 
              options={agents.map(a => ({ value: a.id, label: `${a.name} (${a.model})` }))}
              value={selectedAgentId}
              onChange={setSelectedAgentId}
            />
          </div>
        </div>

        <div className="glass p-5 rounded-xl border border-surface-border">
          <h3 className="text-lg mb-4 font-semibold text-slate-200">Global Requirements</h3>
          <div>
            <label htmlFor="requirements">Custom SLA / Intervention Requirements</label>
            <textarea id="requirements" rows={4} placeholder="e.g., All SOWs must be reviewed by legal..." value={middleProcessReq} onChange={e => setMiddleProcessReq(e.target.value)} />
          </div>
        </div>

        <button type="submit" className="btn btn-primary w-full mt-4 flex items-center justify-center gap-2 py-3">
          {saved ? <><CheckCircle2 size={18} /> Configuration Saved</> : <><Save size={18} /> Save Configuration</>}
        </button>
      </form>
    </div>
  );
};

