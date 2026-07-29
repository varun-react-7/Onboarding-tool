import React, { useEffect, useState, useCallback } from 'react';
import { 
  Cpu, 
  Zap,
  Users,
  Activity,
  Briefcase,
  RefreshCw,
  TrendingUp,
  Clock,
} from 'lucide-react';
import { dashboardApi } from '../api/api';
import type { DashboardStats } from '../types/types';

// ── Colour palette ──────────────────────────────────────────────────────────
const PURPOSE_GRADIENT: Record<string, string> = {
  extraction:               'linear-gradient(90deg,#f59e0b,#fbbf24)',
  indexing:                 'linear-gradient(90deg,#10b981,#34d399)',
  navigation:               'linear-gradient(90deg,#8b5cf6,#a78bfa)',
  generation:               'linear-gradient(90deg,#3b82f6,#60a5fa)',
  evaluation:               'linear-gradient(90deg,#f43f5e,#fb7185)',
  transcript_categorization:'linear-gradient(90deg,#22d3ee,#06b6d4)',
  transcript_analysis:      'linear-gradient(90deg,#06b6d4,#0284c7)',
  input_detection:          'linear-gradient(90deg,#a78bfa,#7c3aed)',
  impact_analysis:          'linear-gradient(90deg,#fb923c,#f97316)',
  validation_audit:         'linear-gradient(90deg,#f43f5e,#be185d)',
  contract_generation:      'linear-gradient(90deg,#0ea5e9,#0369a1)',
};
const PURPOSE_COLOR: Record<string, string> = {
  indexing:                '#10b981',
  navigation:              '#8b5cf6',
  generation:              '#3b82f6',
  extraction:              '#f59e0b',
  evaluation:              '#f43f5e',
  transcript_categorization:'#22d3ee',
  transcript_analysis:     '#06b6d4',
  input_detection:         '#a78bfa',
  impact_analysis:         '#fb923c',
  validation_audit:        '#f43f5e',
  contract_generation:     '#0ea5e9',
};
const PURPOSE_ICON: Record<string, string> = {
  indexing:'🗂️', navigation:'🧭', generation:'✍️', extraction:'🔍',
  evaluation:'🛡️', transcript_categorization:'🏷️', transcript_analysis:'📋',
  input_detection:'🔎', impact_analysis:'⚡', validation_audit:'✅',
  contract_generation:'📜',
};
const PURPOSE_LABEL: Record<string, string> = {
  generation:'Generation', indexing:'Indexing', navigation:'Navigation',
  extraction:'Extraction', evaluation:'Evaluation',
  transcript_categorization:'Transcript Categorization',
  transcript_analysis:'Transcript Analysis', input_detection:'Input Detection',
  impact_analysis:'Impact Analysis', validation_audit:'Validation Audit',
  contract_generation:'Contract Generation',
};

const formatPurpose = (key: string) =>
  PURPOSE_LABEL[key] ?? key.replace(/_/g,' ').replace(/\b\w/g,c=>c.toUpperCase());

// ── Small reusable components ───────────────────────────────────────────────
const KpiCard: React.FC<{
  icon: React.ReactNode; label: string; value: string | number;
  accentColor: string; badge?: string; sub?: string;
}> = ({ icon, label, value, accentColor, badge, sub }) => (
  <div className="glass card p-5 flex flex-col gap-3 relative overflow-hidden" style={{ borderColor: `${accentColor}33` }}>
    <div className="absolute -top-4 -right-4 w-16 h-16 rounded-full pointer-events-none" style={{ background: `radial-gradient(circle,${accentColor}22 0%,transparent 70%)` }} />
    <div className="flex justify-between items-center">
      <div className="p-2.5 rounded-xl" style={{ background: `${accentColor}18`, border: `1px solid ${accentColor}44`, color: accentColor }}>
        {icon}
      </div>
      {badge && (
        <span className="text-[0.6rem] font-bold tracking-wider uppercase py-0.5 px-2 rounded-full" style={{ color: accentColor, background: `${accentColor}18`, border: `1px solid ${accentColor}30` }}>
          {badge}
        </span>
      )}
    </div>
    <div>
      <div className="text-2xl font-extrabold tracking-tight mb-0.5 bg-[linear-gradient(135deg,#fff,#cbd5e1)] bg-clip-text text-transparent">{value}</div>
      <div className="text-[0.75rem] font-medium text-[#94a3b8]">{label}</div>
      {sub && <div className="text-[0.65rem] text-[#64748b] mt-0.5">{sub}</div>}
    </div>
  </div>
);

interface BarRowProps {
  label: string; sub?: string; tokens: number; total: number;
  accentColor?: string; gradient?: string; right?: React.ReactNode;
}
const BarRow: React.FC<BarRowProps> = ({ label, sub, tokens, total, accentColor, gradient, right }) => {
  const pct = total > 0 ? Math.min((tokens / total) * 100, 100) : 0;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between items-center text-[0.73rem]">
        <div>
          <span className="font-semibold text-[#f1f5f9]">{label}</span>
          {sub && <span className="ml-1.5 text-[0.65rem] text-[#64748b]">{sub}</span>}
        </div>
        <div className="flex items-center gap-1.5">
          {right}
          <span className="font-bold" style={{ color: accentColor ?? '#94a3b8' }}>{tokens.toLocaleString()}</span>
          <span className="text-[#475569] text-[0.65rem]">tok</span>
          <span className="text-[#334155] text-[0.65rem]">({pct.toFixed(1)}%)</span>
        </div>
      </div>
      <div className="h-[4px] bg-white/5 rounded-full overflow-hidden">
        <div className="h-full rounded-full transition-all duration-700" style={{ width: `${pct}%`, background: gradient ?? accentColor ?? '#3b82f6', boxShadow: `0 0 8px ${accentColor ?? '#3b82f6'}55` }} />
      </div>
    </div>
  );
};

// ── Main component ──────────────────────────────────────────────────────────
export const DashboardView: React.FC = () => {
  const [stats, setStats]           = useState<DashboardStats | null>(null);
  const [loading, setLoading]       = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const fetchDashboardData = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true); else setLoading(true);
    try {
      const statsData = await dashboardApi.getDashboardStats().catch(() => null);
      if (statsData) setStats(statsData);
      setLastUpdated(new Date());
    } catch (err) {
      console.error('Dashboard fetch error:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboardData();
    // Auto-refresh every 60 seconds
    const timer = setInterval(() => fetchDashboardData(true), 60_000);
    return () => clearInterval(timer);
  }, [fetchDashboardData]);

  // ── Derived data ──────────────────────────────────────────────────────────
  const totalTokens: number       = Number(stats?.total_tokens) || 0;
  const totalInteractions: number = Number(stats?.total_interactions) || 0;
  const byAgent: any[]            = stats?.by_agent   || [];
  const byPurpose: any[]          = stats?.by_purpose || [];
  const byClient: any[]           = stats?.by_client  || [];
  const byProject: any[]          = stats?.by_project || [];

  // Avg tokens per interaction
  const avgTokens = totalInteractions > 0 ? Math.round(totalTokens / totalInteractions) : 0;

  if (loading) {
    return (
      <div className="flex flex-col justify-center items-center h-[60vh] gap-4">
        <div className="animate-spin w-10 h-10 border-4 border-[var(--primary)] border-t-transparent rounded-full" />
        <p className="text-[#64748b] text-sm">Fetching live metrics from Loki…</p>
      </div>
    );
  }

  return (
    <div className="animate-fade-in container pb-16">

      {/* ── Header ── */}
      <header className="mb-7 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[clamp(1.3rem,4vw,1.8rem)] font-extrabold mb-1 bg-[linear-gradient(135deg,#fff,#94a3b8)] bg-clip-text text-transparent tracking-tight">
            AI Observability Dashboard
          </h1>
          <p className="text-[#64748b] text-[0.8rem] font-medium">
            100% Loki-powered · Full pipeline token tracking · Real-time
            {lastUpdated && <span className="ml-2 text-[#475569]">· Updated {lastUpdated.toLocaleTimeString()}</span>}
          </p>
        </div>
        <button
          onClick={() => fetchDashboardData(true)}
          disabled={refreshing}
          className="flex items-center gap-1.5 text-[0.75rem] font-semibold px-3 py-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 transition-all text-[#94a3b8] hover:text-white disabled:opacity-50"
        >
          <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
          {refreshing ? 'Refreshing…' : 'Refresh'}
        </button>
      </header>

      {/* ── KPI Row ── */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-4 mb-7">
        <KpiCard icon={<Zap size={18}/>}      label="Total Tokens Used"   value={totalTokens.toLocaleString()} accentColor="#22d3ee" badge="24 h" />
        <KpiCard icon={<Activity size={18}/>} label="AI Calls Logged"     value={totalInteractions.toLocaleString()} accentColor="#f43f5e" badge="Loki" />
        <KpiCard icon={<TrendingUp size={18}/>} label="Avg Tokens / Call"  value={avgTokens.toLocaleString()} accentColor="#8b5cf6" />
        <KpiCard icon={<Clock size={18}/>}    label="Active Purposes"     value={byPurpose.length} accentColor="#10b981" />
        <KpiCard icon={<Users size={18}/>}    label="Active Clients"      value={byClient.length}  accentColor="#f59e0b" />
      </div>

      {/* ── Three-column usage panels ── */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,300px),1fr))] gap-5 mb-5">

        {/* Usage by Purpose */}
        <div className="glass card p-5 border border-white/[0.07] rounded-[var(--radius-lg)]">
          <div className="flex items-center gap-2 mb-5">
            <div className="flex items-center justify-center w-7 h-7 rounded-lg text-[#f59e0b] bg-[rgba(245,158,11,0.1)]"><Zap size={13}/></div>
            <h3 className="m-0 text-[0.88rem] font-bold">Usage by AI Purpose</h3>
          </div>
          <div className="flex flex-col gap-4">
            {byPurpose.map((p: any) => (
              <BarRow
                key={p.purpose}
                label={formatPurpose(p.purpose)}
                tokens={Number(p.total_tokens)||0}
                total={totalTokens}
                accentColor={PURPOSE_COLOR[p.purpose] ?? '#94a3b8'}
                gradient={PURPOSE_GRADIENT[p.purpose]}
                right={<span className="text-base">{PURPOSE_ICON[p.purpose] ?? '🤖'}</span>}
              />
            ))}
            {byPurpose.length === 0 && <p className="text-center text-[#475569] text-sm py-4">No data yet.</p>}
          </div>
        </div>

        {/* Usage by Agent */}
        <div className="glass card p-5 border border-white/[0.07] rounded-[var(--radius-lg)]">
          <div className="flex items-center gap-2 mb-5">
            <div className="flex items-center justify-center w-7 h-7 rounded-lg text-[#8b5cf6] bg-[rgba(139,92,246,0.1)]"><Cpu size={13}/></div>
            <h3 className="m-0 text-[0.88rem] font-bold">Usage by AI Agent</h3>
          </div>
          <div className="flex flex-col gap-4">
            {byAgent.map((item: any) => (
              <BarRow
                key={`${item.agent_name}-${item.model}`}
                label={item.agent_name}
                sub={item.model}
                tokens={Number(item.total_tokens)||0}
                total={totalTokens}
                accentColor="#8b5cf6"
                gradient="linear-gradient(90deg,#3b82f6,#8b5cf6)"
              />
            ))}
            {byAgent.length === 0 && <p className="text-center text-[#475569] text-sm py-4">No agent activity.</p>}
          </div>
        </div>

        {/* Usage by Client */}
        <div className="glass card p-5 border border-white/[0.07] rounded-[var(--radius-lg)]">
          <div className="flex items-center gap-2 mb-5">
            <div className="flex items-center justify-center w-7 h-7 rounded-lg text-[#10b981] bg-[rgba(16,185,129,0.1)]"><Users size={13}/></div>
            <h3 className="m-0 text-[0.88rem] font-bold">Usage by Client</h3>
          </div>
          <div className="flex flex-col gap-4">
            {byClient.map((item: any) => (
              <BarRow
                key={item.client_name}
                label={item.client_name}
                tokens={Number(item.total_tokens)||0}
                total={totalTokens}
                accentColor="#10b981"
                gradient="linear-gradient(90deg,#10b981,#34d399)"
              />
            ))}
            {byClient.length === 0 && <p className="text-center text-[#475569] text-sm py-4">No client data.</p>}
          </div>
        </div>
      </div>

      {/* ── Usage by Project ── */}
      <div className="mb-5">
        <div className="glass card p-5 border border-white/[0.07] rounded-[var(--radius-lg)]">
          <div className="flex items-center gap-2 mb-5">
            <div className="flex items-center justify-center w-7 h-7 rounded-lg text-[var(--primary)] bg-[rgba(14,165,233,0.1)]"><Briefcase size={13}/></div>
            <h3 className="m-0 text-[0.88rem] font-bold">Usage by Project</h3>
          </div>
          <div className="flex flex-col gap-4">
            {byProject.map((item: any) => (
              <BarRow
                key={item.project_name}
                label={item.project_name}
                tokens={Number(item.total_tokens)||0}
                total={totalTokens}
                accentColor="#0ea5e9"
                gradient="linear-gradient(90deg,#0ea5e9,#22d3ee)"
              />
            ))}
            {byProject.length === 0 && <p className="text-center text-[#475569] text-sm py-4">No project data.</p>}
          </div>
        </div>
      </div>
    </div>
  );
};
