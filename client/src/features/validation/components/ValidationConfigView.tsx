import { useState, useEffect } from 'react';
import {
  Shield, Save, Loader2, Search, CheckCircle2,
  Lightbulb, ToggleLeft, ToggleRight, Plus, Trash2, Bot
} from 'lucide-react';
import { api } from '../../../lib/api';
import { useModal } from '../../../components/ui/Modal';
import { PermissionGate } from '../../../components/auth/PermissionGate';
import { Dropdown } from '../../../components/ui/Dropdown';
import type { Agent } from '../../../types';
import type { ValidationConfig } from '../types';

const emptyConfig = (): Partial<ValidationConfig> => ({
  id: '',
  name: '',
  prompt: '',
  is_active: false,
});

export const ValidationConfigView = () => {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [configs, setConfigs] = useState<ValidationConfig[]>([]);
  const [selected, setSelected] = useState<Partial<ValidationConfig>>(emptyConfig());
  const [isNew, setIsNew] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Global validation agent (stored in system_settings)
  const [validationAgentId, setValidationAgentId] = useState<string>('');
  const [savingAgent, setSavingAgent] = useState(false);

  const { alert: showAlert, confirm: showConfirm } = useModal();

  const fetchData = async () => {
    try {
      const [agentsData, configsData, settings] = await Promise.all([
        api.get<Agent[]>('/agents/'),
        api.get<ValidationConfig[]>('/validation/configs/'),
        api.get<any[]>('/system/settings/'),
      ]);
      setAgents(agentsData);
      setConfigs(configsData);

      const agentSetting = settings.find((s: any) => s.key === 'active_validation_agent_id');
      setValidationAgentId(agentSetting?.value && agentSetting.value !== 'none' ? agentSetting.value : '');

      if (configsData.length > 0 && !selected.id) {
        const active = configsData.find(c => c.is_active) ?? configsData[0];
        setSelected(active);
        setIsNew(false);
      }
    } catch (error) {
      console.error('Failed to fetch validation data', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, []);

  const handleNew = () => {
    setSelected(emptyConfig());
    setIsNew(true);
  };

  const handleSelectConfig = (cfg: ValidationConfig) => {
    setSelected(cfg);
    setIsNew(false);
  };

  const handleSetActive = async (cfg: ValidationConfig) => {
    try {
      await api.put(`/validation/configs/${cfg.id}`, { is_active: true });
      await fetchData();
      showAlert({ title: 'Activated', message: `"${cfg.name}" is now the active validation config.`, variant: 'success' });
    } catch (err: any) {
      showAlert({ title: 'Error', message: err.message || 'Failed to activate config.', variant: 'error' });
    }
  };

  const handleDelete = async (cfg: ValidationConfig) => {
    showConfirm({
      title: 'Delete Config',
      message: `Are you sure you want to delete "${cfg.name}"? This cannot be undone.`,
      variant: 'danger',
      onConfirm: async () => {
        try {
          await api.delete(`/validation/configs/${cfg.id}`);
          await fetchData();
          setSelected(emptyConfig());
          setIsNew(false);
        } catch (err: any) {
          showAlert({ title: 'Error', message: err.message || 'Failed to delete config.', variant: 'error' });
        }
      }
    });
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: selected.name,
        prompt: selected.prompt ?? '',
        is_active: selected.is_active ?? false,
      };
      if (isNew) {
        const created = await api.post<ValidationConfig>('/validation/configs/', payload);
        setSelected(created);
        setIsNew(false);
      } else {
        await api.put(`/validation/configs/${selected.id}`, payload);
      }
      await fetchData();
      showAlert({ title: 'Saved', message: 'Validation configuration saved successfully.', variant: 'success' });
    } catch (error: any) {
      showAlert({ title: 'Error', message: error.message || 'Failed to save configuration.', variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAgent = async () => {
    setSavingAgent(true);
    try {
      await api.post('/system/settings/', {
        key: 'active_validation_agent_id',
        value: validationAgentId || 'none',
      });
      showAlert({ title: 'Saved', message: 'Validation agent updated successfully.', variant: 'success' });
    } catch (error: any) {
      showAlert({ title: 'Error', message: error.message || 'Failed to save agent.', variant: 'error' });
    } finally {
      setSavingAgent(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center p-10">
        <Loader2 className="animate-spin text-primary" size={48} />
      </div>
    );
  }

  const agentOptions = agents.map(a => ({ value: a.id, label: `${a.name} (${a.model})` }));
  const selectedAgent = agents.find(a => a.id === validationAgentId);

  const howItWorks = [
    {
      icon: <Search size={18} />,
      textColor: 'text-sky-400',
      bgColor: 'bg-sky-400/10',
      title: 'Contextual Analysis',
      desc: 'The validator receives structured node outlines (heading + summary + tags) for each generated document — never raw content — keeping token usage efficient.',
    },
    {
      icon: <CheckCircle2 size={18} />,
      textColor: 'text-emerald-400',
      bgColor: 'bg-emerald-400/10',
      title: 'Consistency Check',
      desc: 'Detects discrepancies between technical and business requirements to eliminate conflicting or duplicate specs across artifacts.',
    },
    {
      icon: <Lightbulb size={18} />,
      textColor: 'text-amber-400',
      bgColor: 'bg-amber-400/10',
      title: 'Gap Identification',
      desc: 'Flags missing sections across artifacts and surfaces them as actionable suggestions so the project package is complete before delivery.',
    },
  ];

  return (
    <div className="container animate-fade-in">
      {/* Header */}
      <div className="flex justify-between items-center mb-8 flex-wrap gap-4">
        <div>
          <h1 className="flex items-center gap-3 m-0 mb-1.5">
            <Shield className="text-primary" size={28} /> Validation Config
          </h1>
          <p className="text-muted m-0 text-sm">
            Configure the AI agent and prompt for cross-document consistency validation.
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-6">

        {/* ── AGENT ASSIGNMENT — full width top card ── */}
        <div className="glass card overflow-visible z-50 p-7">
          <div className="flex items-center gap-2.5 pb-4 mb-5 border-b border-white/[0.06]">
            <div className="p-2 bg-violet-500/10 rounded-lg text-violet-400">
              <Bot size={18} />
            </div>
            <div>
              <div className="font-bold text-sm">Validation AI Agent</div>
              <div className="text-xs text-slate-500">The agent used for all validation audit runs</div>
            </div>
          </div>

          <div className="flex items-end gap-4 flex-wrap">
            <div className="flex-1 min-w-[260px]">
              <label className="block text-[0.7rem] font-bold text-slate-500 uppercase tracking-widest mb-2">
                Assigned Agent
              </label>
              <div className="rounded-xl bg-white/[0.04] p-[2px]">
                <Dropdown
                  options={agentOptions}
                  value={validationAgentId}
                  onChange={setValidationAgentId}
                  placeholder="Select a Validation Agent"
                />
              </div>
            </div>

            {selectedAgent && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-violet-500/10 border border-violet-500/20 text-xs text-violet-300 shrink-0 mb-[2px]">
                <Bot size={13} />
                <span className="font-medium">{selectedAgent.model}</span>
              </div>
            )}

            <PermissionGate permission="validation.config.manage">
              <button
                type="button"
                onClick={handleSaveAgent}
                disabled={savingAgent}
                className="btn btn-primary flex items-center gap-2 shrink-0 mb-[2px]"
              >
                {savingAgent ? <Loader2 className="animate-spin" size={15} /> : <Save size={15} />}
                {savingAgent ? 'Saving…' : 'Save Agent'}
              </button>
            </PermissionGate>
          </div>

          <p className="text-xs text-slate-500 mt-3 mb-0">
            Use a high-reasoning model like <strong className="text-slate-400">GPT-4o</strong> or{' '}
            <strong className="text-slate-400">Claude 3.5 Sonnet</strong> for accurate cross-document analysis.
            This agent is shared across all configs — change it here and save to update all future validation runs.
          </p>
        </div>

        {/* ── BOTTOM — Config list + form | How it works ── */}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,480px),1fr))] gap-6 items-start">

          {/* LEFT — Config list + form */}
          <div className="flex flex-col gap-4">

            {/* Config list */}
            {configs.length > 0 && (
              <div className="glass card p-4 flex flex-col gap-2">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-widest">
                    Saved Configs
                  </span>
                  <button
                    onClick={handleNew}
                    className="flex items-center gap-1 text-xs text-primary hover:text-primary/80 font-medium transition-colors"
                  >
                    <Plus size={13} /> New
                  </button>
                </div>
                {configs.map(cfg => (
                  <div
                    key={cfg.id}
                    className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl cursor-pointer transition-all duration-150 ${
                      selected.id === cfg.id
                        ? 'bg-primary/10 border border-primary/25'
                        : 'hover:bg-white/[0.04] border border-transparent'
                    }`}
                    onClick={() => handleSelectConfig(cfg)}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {cfg.is_active ? (
                        <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                      ) : (
                        <span className="w-2 h-2 rounded-full bg-slate-600 shrink-0" />
                      )}
                      <span className="text-sm text-slate-200 truncate font-medium">{cfg.name}</span>
                      {cfg.is_active && (
                        <span className="text-[0.65rem] font-bold uppercase tracking-wider text-emerald-400 bg-emerald-400/10 px-1.5 py-0.5 rounded-full shrink-0">
                          Active
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {!cfg.is_active && (
                        <button
                          onClick={e => { e.stopPropagation(); handleSetActive(cfg); }}
                          className="text-[0.7rem] text-slate-500 hover:text-emerald-400 transition-colors font-medium"
                          title="Set as active"
                        >
                          Activate
                        </button>
                      )}
                      <button
                        onClick={e => { e.stopPropagation(); handleDelete(cfg); }}
                        className="text-slate-600 hover:text-red-400 transition-colors"
                        title="Delete config"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Config form */}
            <form onSubmit={handleSaveConfig} className="glass card overflow-visible p-7 flex flex-col gap-6">
              <div className="flex items-center gap-2.5 pb-4 border-b border-white/[0.06]">
                <div className="p-2 bg-primary/10 rounded-lg text-primary">
                  <Shield size={18} />
                </div>
                <div>
                  <div className="font-bold text-sm">
                    {isNew ? 'New Configuration' : 'Validation Settings'}
                  </div>
                  <div className="text-xs text-slate-500">Prompt · Config Name · Active toggle</div>
                </div>
              </div>

              {/* Config Name */}
              <div>
                <label className="block text-[0.7rem] font-bold text-slate-500 uppercase tracking-widest mb-2">
                  Configuration Name
                </label>
                <input
                  type="text"
                  value={selected.name ?? ''}
                  onChange={e => setSelected({ ...selected, name: e.target.value })}
                  placeholder="e.g. Standard Technical Validation"
                  required
                  className="w-full py-3 px-4 rounded-xl box-border"
                />
              </div>

              {/* Validation Prompt — optional */}
              <div>
                <label className="block text-[0.7rem] font-bold text-slate-500 uppercase tracking-widest mb-2">
                  Additional Prompt{' '}
                  <span className="text-slate-600 normal-case font-normal tracking-normal">(optional)</span>
                </label>
                <textarea
                  value={selected.prompt ?? ''}
                  onChange={e => setSelected({ ...selected, prompt: e.target.value })}
                  placeholder="Leave blank to use the system prompt only, or add extra instructions here…"
                  rows={9}
                  className="w-full bg-white/[0.04] border border-white/[0.08] rounded-xl p-4 text-slate-300 text-sm leading-relaxed resize-y outline-none font-inherit box-border transition-colors duration-200 focus:border-primary/30 custom-scrollbar"
                />
                <p className="text-xs text-slate-500 mt-1.5 m-0">
                  The base system prompt always runs. Anything written here is appended as additional instructions.
                </p>
              </div>

              {/* Active toggle */}
              <div className="flex items-center justify-between p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                <div>
                  <div className="text-sm font-medium text-slate-200">Set as Active Config</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Only one config can be active at a time.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelected({ ...selected, is_active: !selected.is_active })}
                  className="text-primary transition-colors"
                >
                  {selected.is_active
                    ? <ToggleRight size={32} className="text-emerald-400" />
                    : <ToggleLeft size={32} className="text-slate-600" />
                  }
                </button>
              </div>

              <PermissionGate permission="validation.config.manage">
                <button
                  type="submit"
                  className="btn btn-primary flex items-center gap-2 self-end"
                  disabled={saving}
                >
                  {saving ? <Loader2 className="animate-spin" size={16} /> : <Save size={16} />}
                  {saving ? 'Saving…' : isNew ? 'Create Configuration' : 'Save Configuration'}
                </button>
              </PermissionGate>
            </form>
          </div>

          {/* RIGHT — How It Works */}
          <div className="flex flex-col gap-4">
            <div className="glass card p-7">
              <div className="flex items-center gap-2.5 pb-4 mb-4 border-b border-white/[0.06]">
                <div className="p-2 bg-violet-500/10 rounded-lg text-violet-400">
                  <Lightbulb size={18} />
                </div>
                <div>
                  <div className="font-bold text-sm">How it Works</div>
                  <div className="text-xs text-slate-500">3-phase AI validation pipeline</div>
                </div>
              </div>

              <div className="flex flex-col gap-4">
                {howItWorks.map((item, i) => (
                  <div
                    key={i}
                    className="flex gap-4 p-4 bg-white/[0.02] rounded-xl border border-white/[0.04]"
                  >
                    <div className={`p-2.5 rounded-xl shrink-0 h-fit ${item.bgColor} ${item.textColor}`}>
                      {item.icon}
                    </div>
                    <div>
                      <div className={`font-bold text-sm mb-1.5 ${item.textColor}`}>{item.title}</div>
                      <p className="text-xs text-slate-500 m-0 leading-relaxed">{item.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Tips */}
            <div className="glass card p-6 border border-primary/15 bg-primary/[0.03]">
              <div className="text-xs font-bold text-primary uppercase tracking-widest mb-3">
                💡 Best Practices
              </div>
              <ul className="m-0 pl-5 flex flex-col gap-2">
                <li className="text-xs text-slate-500 leading-relaxed">
                  Run validation <strong className="text-slate-400">after all documents</strong> are
                  generated to get the most complete consistency check.
                </li>
                <li className="text-xs text-slate-500 leading-relaxed">
                  Keep any additional prompt focused on{' '}
                  <strong className="text-slate-400">gaps and conflicts</strong> — the base system
                  prompt already handles general validation.
                </li>
                <li className="text-xs text-slate-500 leading-relaxed">
                  Only <strong className="text-slate-400">one config can be active</strong> at a time.
                  Use the toggle or the "Activate" button in the config list.
                </li>
                <li className="text-xs text-slate-500 leading-relaxed">
                  The <strong className="text-slate-400">agent is shared</strong> across all configs —
                  change it above and save to update all future validation runs.
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
