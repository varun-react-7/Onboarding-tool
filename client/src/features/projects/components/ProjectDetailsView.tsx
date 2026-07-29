import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  FileText,
  Calendar,
  Clock,
  Download,
  Loader2,
  ArrowLeft,
  Briefcase,
  Zap,
  Eye,
  MessageSquare,
  Tag,
  Edit2,
  Mail,
  Phone,
  MapPin,
  AlertCircle,
  CalendarRange,
  FileSignature,
  Users,
  UploadCloud,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { UploadProjectDocumentModal } from './UploadProjectDocumentModal';
import { projectsApi } from '../api/api';
import type { Artifact, Project, AppDocument } from '../types/types';
import type { Client } from '../../clients/types/types';
import { useModal } from '../../../components/ui/Modal';
import { ArtifactPreviewModal } from '../../../components/ui/ArtifactPreviewModal';
import { ClientEditModal } from '../../clients/components/ClientEditModal';
import { ProjectEditModal } from './ProjectEditModal';
import { usePricingModels } from '../../pricing-configuration/hooks/usePricingModels';
import { ContractList } from '../../contracts/list/ContractList';
import { ContractWizard } from '../../contracts/generation/ContractWizard';
import { useContractGeneration } from '../../contracts/hooks/useContractGeneration';
import { useAuthStore } from '../../../stores/authStore';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

const ARTIFACTS_PER_PAGE = 5;

interface PaginatedArtifacts {
  items: Artifact[];
  total: number;
  page: number;
  limit: number;
  pages: number;
}

// ── Compact pagination component ─────────────────────────────────────────────
const Pagination = ({
  page,
  pages,
  total,
  limit,
  onPageChange,
}: {
  page: number;
  pages: number;
  total: number;
  limit: number;
  onPageChange: (p: number) => void;
}) => {
  if (pages <= 1) return null;
  const start = (page - 1) * limit + 1;
  const end = Math.min(page * limit, total);
  return (
    <div className="flex items-center justify-between mt-5 pt-4 border-t border-white/[0.06]">
      <span className="text-xs text-slate-500">
        {start}–{end} of {total}
      </span>
      <div className="flex items-center gap-1.5">
        <button
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          className="p-1.5 rounded-lg bg-white/5 border border-white/[0.08] text-slate-400 hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed transition-all outline-none"
        >
          <ChevronLeft size={14} />
        </button>

        {Array.from({ length: pages }, (_, i) => i + 1)
          .filter(p => p === 1 || p === pages || Math.abs(p - page) <= 1)
          .reduce<(number | '…')[]>((acc, p, idx, arr) => {
            if (idx > 0 && (p as number) - (arr[idx - 1] as number) > 1) acc.push('…');
            acc.push(p);
            return acc;
          }, [])
          .map((p, i) =>
            p === '…' ? (
              <span key={`ellipsis-${i}`} className="text-slate-600 text-xs px-1">…</span>
            ) : (
              <button
                key={p}
                onClick={() => onPageChange(p as number)}
                className={`w-7 h-7 rounded-lg text-xs font-bold transition-all outline-none border ${
                  page === p
                    ? 'bg-primary text-white border-primary shadow-lg shadow-primary/20'
                    : 'bg-white/5 border-white/[0.08] text-slate-400 hover:text-white hover:bg-white/10'
                }`}
              >
                {p}
              </button>
            )
          )}

        <button
          onClick={() => onPageChange(page + 1)}
          disabled={page >= pages}
          className="p-1.5 rounded-lg bg-white/5 border border-white/[0.08] text-slate-400 hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed transition-all outline-none"
        >
          <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
};

export const ProjectDetailsView = () => {
  const { projectId } = useParams<'projectId'>();
  const navigate = useNavigate();
  const session = useAuthStore(state => state.session);
  const [project, setProject] = useState<Project | null>(null);
  const { models: pricingModels } = usePricingModels();
  const [client, setClient] = useState<Client | null>(null);
  const [artifactData, setArtifactData] = useState<PaginatedArtifacts>({ items: [], total: 0, page: 1, limit: ARTIFACTS_PER_PAGE, pages: 1 });
  const [artifactsLoading, setArtifactsLoading] = useState(false);
  const [documents, setDocuments] = useState<AppDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'docs' | 'contracts'>('docs');
  const [isWizardOpen, setIsWizardOpen] = useState(false);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [viewingArtifact, setViewingArtifact] = useState<{ title: string; content: string; agentName?: string; generatedAt?: string; art: Artifact } | null>(null);
  const [contractRefreshKey, setContractRefreshKey] = useState(0);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const { openModal, closeModal, alert: showAlert } = useModal();
  const { generate, generateWithLetterhead } = useContractGeneration(projectId);

  const fetchArtifacts = useCallback(async (page: number) => {
    if (!projectId) return;
    setArtifactsLoading(true);
    try {
      const data = await projectsApi.getProjectArtifacts(projectId, page, ARTIFACTS_PER_PAGE);
      setArtifactData(data);
    } catch (err) {
      console.error('Failed to fetch artifacts', err);
    } finally {
      setArtifactsLoading(false);
    }
  }, [projectId]);

  const fetchData = async () => {
    if (!projectId) return;
    try {
      const [projectData, artifactsData, documentsData] = await Promise.all([
        projectsApi.getProject(projectId),
        projectsApi.getProjectArtifacts(projectId, 1, ARTIFACTS_PER_PAGE),
        projectsApi.getProjectDocuments(projectId),
      ]);
      setProject(projectData);
      setArtifactData(artifactsData);
      setDocuments(documentsData);
      try {
        const clientData = await projectsApi.getClient(projectData.client_id);
        setClient(clientData);
      } catch (cErr) {
        console.error('Failed to fetch client', cErr);
      }
    } catch (error) {
      console.error('Failed to fetch project details', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, [projectId]);

  const handleArtifactPageChange = (p: number) => {
    fetchArtifacts(p);
  };

  const downloadArtifact = async (art: Artifact) => {
    setDownloadingId(art.id);
    try {
      const response = await fetch(`${API_BASE_URL}/artifacts/${art.id}/download`, {
        headers: { Authorization: `Bearer ${session?.access_token}` },
      });
      if (!response.ok) throw new Error('Failed to fetch download');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const timestamp = new Date(art.created_at).toISOString().replace(/[-:T]/g, '').slice(0, 14);
      const safeDocName = art.artifact_type.replace(/\s+/g, '_');
      a.download = `Document_${safeDocName}_${timestamp}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Download failed', error);
      showAlert({ title: 'Error', message: 'Failed to download document.', variant: 'error' });
    } finally {
      setDownloadingId(null);
    }
  };

  const viewArtifact = async (art: Artifact) => {
    openModal(
      <div className="flex flex-col items-center justify-center p-20">
        <Loader2 className="animate-spin text-primary mb-4" size={40} />
        <p className="text-muted">Fetching document from storage…</p>
      </div>,
      { title: art.artifact_type, size: 'lg' }
    );
    try {
      const { content } = await projectsApi.getArtifactContent(art.id);
      closeModal();
      setViewingArtifact({
        title: art.artifact_type,
        content,
        agentName: art.agent_name || 'AI Assistant',
        generatedAt: new Date(art.created_at).toLocaleDateString(),
        art,
      });
    } catch (err) {
      console.error(err);
      closeModal();
      showAlert({ title: 'Error', message: 'Failed to load content', variant: 'error' });
    }
  };

  if (loading)
    return (
      <div className="flex justify-center items-center min-h-[60vh]">
        <Loader2 className="animate-spin text-primary" size={48} />
      </div>
    );

  if (!project)
    return (
      <div className="container text-center p-20">
        <h3>Project not found</h3>
        <button onClick={() => navigate('/projects')} className="btn btn-primary mt-4">Back to Projects</button>
      </div>
    );

  const isDatesMissing = !project.start_date || !project.end_date;
  const statusColor = project.status === 'active' ? '#10b981' : '#64748b';

  return (
    <div className="container animate-fade-in pb-16">
      {/* Back Button */}
      <button
        onClick={() => navigate('/projects')}
        className="inline-flex items-center gap-2 mb-6 text-slate-400 hover:text-white text-sm font-medium transition-colors outline-none bg-transparent border-none cursor-pointer py-1 px-0"
      >
        <ArrowLeft size={16} /> Back to Projects
      </button>

      {/* Warning Banner */}
      {isDatesMissing && (
        <div className="flex items-start gap-3.5 p-4 mb-7 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 text-sm">
          <AlertCircle size={18} className="shrink-0 mt-0.5" />
          <div className="flex-1 leading-relaxed">
            <span className="font-bold">Missing Project Timeline Dates:</span> Start and End dates are required by legal compilation engines to compute SLA timelines.
          </div>
        </div>
      )}

      {/* ── Project Hero Card ───────────────────────────────────────────── */}
      <div className="glass rounded-3xl border border-white/[0.06] mb-8 overflow-hidden">
        {/* Top accent bar */}
        <div className="h-1 w-full" style={{ background: 'linear-gradient(90deg,var(--primary),#8b5cf6,#10b981)' }} />
        <div className="p-7 flex items-start justify-between gap-6 flex-wrap">
          {/* Left: name + description */}
          <div className="flex items-start gap-4 flex-1 min-w-[260px]">
            <div className="p-3 rounded-2xl bg-primary/10 border border-primary/20 text-primary shrink-0">
              <Briefcase size={22} />
            </div>
            <div>
              <div className="flex items-center gap-3 flex-wrap mb-1.5">
                <h1 className="m-0 text-xl font-black text-slate-100 leading-snug">{project.name}</h1>
                <span
                  className="inline-flex items-center gap-1.5 text-[0.65rem] font-bold tracking-widest uppercase px-2.5 py-1 rounded-full border"
                  style={{ color: statusColor, background: `${statusColor}18`, borderColor: `${statusColor}40` }}
                >
                  <span className="w-1.5 h-1.5 rounded-full" style={{ background: statusColor }} />
                  {project.status}
                </span>
                <button
                  onClick={() =>
                    openModal(
                      <ProjectEditModal
                        project={project}
                        pricingModels={pricingModels}
                        onSave={() => { fetchData(); closeModal(); showAlert({ title: 'Success', message: 'Project details updated.', variant: 'success' }); }}
                        onCancel={closeModal}
                      />,
                      { title: '', size: 'md' }
                    )
                  }
                  className="p-2 bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white rounded-xl border border-white/[0.08] transition-all outline-none cursor-pointer"
                  title="Edit Project"
                >
                  <Edit2 size={13} />
                </button>
              </div>
              {project.description && (
                <p className="m-0 text-slate-400 text-sm leading-relaxed max-w-xl">{project.description}</p>
              )}
            </div>
          </div>
          {/* Right: timestamps */}
          <div className="flex flex-col gap-1.5 text-[0.72rem] text-slate-500 min-w-[140px] text-right">
            <span className="flex items-center justify-end gap-1.5"><Calendar size={11} /> Created {new Date(project.created_at).toLocaleDateString()}</span>
            <span className="flex items-center justify-end gap-1.5"><Clock size={11} /> {new Date(project.created_at).toLocaleTimeString()}</span>
          </div>
        </div>
      </div>

      {/* ── Two-column info cards ──────────────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-8">
        {/* Timeline */}
        <div className="glass p-5 rounded-2xl border border-white/[0.06]">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-300 mb-4 pb-3 border-b border-white/[0.05]">
            <CalendarRange size={14} className="text-primary" /> Project Delivery Timeline
          </div>
          <div className="grid grid-cols-2 gap-4">
            {[
              { label: 'Start Date', value: project.start_date ? new Date(project.start_date).toLocaleDateString() : 'Not Set', icon: '🚀' },
              { label: 'End Date', value: project.end_date ? new Date(project.end_date).toLocaleDateString() : 'Not Set', icon: '🏁' },
            ].map(({ label, value, icon }) => (
              <div key={label} className="bg-white/[0.03] rounded-xl p-3 border border-white/[0.05]">
                <div className="text-[0.65rem] text-slate-500 uppercase tracking-wider font-bold mb-1.5 flex items-center gap-1.5">
                  <span>{icon}</span> {label}
                </div>
                <div className="text-sm font-bold text-slate-200">{value}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Client Profile */}
        <div className="glass p-5 rounded-2xl border border-white/[0.06]">
          <div className="flex items-center justify-between mb-4 pb-3 border-b border-white/[0.05]">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-300">
              <Users size={14} className="text-primary" /> Client Profile & Contact
            </div>
            {client && (
              <button
                onClick={() =>
                  openModal(
                    <ClientEditModal
                      client={client}
                      onSave={() => { fetchData(); closeModal(); showAlert({ title: 'Success', message: 'Client profile updated.', variant: 'success' }); }}
                      onCancel={closeModal}
                    />,
                    { title: '', size: 'md' }
                  )
                }
                className="p-1.5 text-slate-400 hover:text-white bg-white/5 hover:bg-white/10 rounded-lg border border-white/[0.07] transition-all cursor-pointer outline-none"
                title="Edit Client"
              >
                <Edit2 size={11} />
              </button>
            )}
          </div>
          <div className="flex flex-col gap-2 text-sm">
            <div className="font-bold text-slate-100">{client?.name || project.client_name || 'Unnamed Client'}</div>
            {client?.email && (
              <div className="flex items-center gap-2 text-slate-400 text-xs">
                <Mail size={12} className="text-slate-500 shrink-0" /> {client.email}
              </div>
            )}
            {client?.phone && (
              <div className="flex items-center gap-2 text-slate-400 text-xs">
                <Phone size={12} className="text-slate-500 shrink-0" /> {client.phone}
              </div>
            )}
            {client?.address && (
              <div className="flex items-center gap-2 text-slate-400 text-xs">
                <MapPin size={12} className="text-slate-500 shrink-0" /> {client.address}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Tab navigation ────────────────────────────────────────────────── */}
      <div className="flex gap-2 p-1 mb-8 rounded-2xl bg-white/[0.02] border border-white/[0.06] max-w-fit">
        {([
          { id: 'docs', label: 'Documents & AI Artifacts', icon: <MessageSquare size={14} /> },
          { id: 'contracts', label: 'Legal Contracts', icon: <FileSignature size={14} /> },
        ] as const).map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold transition-all duration-200 outline-none border-none cursor-pointer select-none ${
              activeTab === tab.id
                ? 'bg-primary text-white shadow-lg shadow-primary/20'
                : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
            }`}
          >
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>

      {/* ── Documents & AI Artifacts tab ──────────────────────────────────── */}
      {activeTab === 'docs' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mt-2">

          {/* Source Documents */}
          <div>
            <div className="flex items-center justify-between mb-5">
              <h2 className="flex items-center gap-3 text-lg font-extrabold m-0">
                <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400"><MessageSquare size={18} /></div>
                Source Documents
              </h2>
              <button
                onClick={() => setIsUploadModalOpen(true)}
                className="btn btn-secondary flex items-center gap-2 px-3.5 py-2 text-xs font-bold hover:scale-[1.02] active:scale-95 transition-all border border-white/[0.08]"
              >
                <UploadCloud size={13} /> Upload
              </button>
            </div>
            <div className="flex flex-col gap-3">
              {documents.length === 0 ? (
                <div className="glass p-10 text-center text-slate-500 rounded-2xl border border-dashed border-white/[0.07] text-sm">
                  <FileText size={32} className="mx-auto mb-3 opacity-30" />
                  No source files uploaded yet.
                </div>
              ) : (
                documents.map(doc => (
                  <div key={doc.id} className="glass p-4 flex justify-between items-center gap-4 hover-glow rounded-2xl transition-all">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="bg-emerald-500/10 p-2.5 rounded-xl text-emerald-400 shrink-0">
                        <FileText size={16} />
                      </div>
                      <div className="min-w-0">
                        <h4 className="m-0 text-sm font-semibold truncate">{doc.name}</h4>
                        {doc.category && doc.category !== 'General' && doc.category !== 'Error' && (
                          <div className="inline-flex items-center gap-1.5 bg-sky-500/10 border border-sky-500/25 py-0.5 px-2 rounded-full mt-1.5">
                            <Tag size={9} className="text-sky-400" strokeWidth={2.5} />
                            <span className="text-sky-300 text-[0.6rem] font-bold tracking-wider uppercase">{doc.category}</span>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="text-[0.7rem] text-slate-500 whitespace-nowrap shrink-0">
                      {new Date(doc.created_at).toLocaleDateString()}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* AI Artifacts */}
          <div>
            <div className="flex items-center justify-between mb-5">
              <h2 className="flex items-center gap-3 text-lg font-extrabold m-0">
                <div className="p-2 rounded-xl bg-primary/10 text-primary"><Zap size={18} /></div>
                AI Artifacts
                {artifactData.total > 0 && (
                  <span className="text-xs font-normal text-slate-500 bg-white/5 border border-white/[0.07] px-2 py-0.5 rounded-full ml-1">
                    {artifactData.total} total
                  </span>
                )}
              </h2>
            </div>

            <div className="flex flex-col gap-3">
              {artifactsLoading ? (
                <div className="flex justify-center py-10">
                  <Loader2 className="animate-spin text-primary" size={28} />
                </div>
              ) : artifactData.items.length === 0 ? (
                <div className="glass p-10 text-center text-slate-500 rounded-2xl border border-dashed border-white/[0.07] text-sm">
                  <Zap size={32} className="mx-auto mb-3 opacity-30" />
                  No AI documents generated yet.
                </div>
              ) : (
                artifactData.items.map(art => (
                  <div key={art.id} className="glass p-4 flex justify-between items-center gap-4 hover-glow rounded-2xl transition-all">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="bg-primary/10 p-2.5 rounded-xl text-primary shrink-0"><Zap size={16} /></div>
                      <div className="min-w-0">
                        <h4 className="m-0 text-sm font-semibold truncate">{art.artifact_type}</h4>
                        <p className="m-0 mt-0.5 text-[0.7rem] text-slate-500">{art.agent_name || 'AI Assistant'}</p>
                      </div>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <button
                        onClick={() => viewArtifact(art)}
                        className="btn btn-secondary p-2 rounded-xl"
                        title="View"
                      >
                        <Eye size={14} />
                      </button>
                      <button
                        onClick={() => downloadArtifact(art)}
                        className="btn btn-primary p-2 rounded-xl"
                        title="Download"
                        disabled={downloadingId === art.id}
                      >
                        {downloadingId === art.id ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <Pagination
              page={artifactData.page}
              pages={artifactData.pages}
              total={artifactData.total}
              limit={artifactData.limit}
              onPageChange={handleArtifactPageChange}
            />
          </div>
        </div>
      )}

      {/* ── Legal Contracts tab ──────────────────────────────────────────── */}
      <div className={activeTab === 'contracts' ? 'mt-2 animate-fade-in flex flex-col gap-6' : 'hidden'}>
        <div className="flex justify-between items-center flex-wrap gap-4">
          <div>
            <h2 className="m-0 text-lg font-extrabold flex items-center gap-3">
              <div className="p-2 rounded-xl bg-primary/10 text-primary"><FileSignature size={18} /></div>
              Generated Legal Contracts
            </h2>
            <p className="text-slate-500 text-xs m-0 mt-1 ml-11">
              Compile client onboarding terms, select default clauses, and bundle pricing frameworks.
            </p>
          </div>
          <button
            onClick={() => {
              if (isDatesMissing) {
                showAlert({ title: 'Timeline Dates Missing', message: 'Start Date and End Date must be set before contract compilation.', variant: 'error' });
                return;
              }
              setIsWizardOpen(true);
            }}
            className="btn btn-primary flex items-center gap-2 py-2.5 px-5 text-xs font-black shadow-lg shadow-primary/20 hover:scale-[1.02] active:scale-95 transition-all"
          >
            <Zap size={13} /> Launch Contract Wizard
          </button>
        </div>
        <ContractList
          projectId={projectId || ''}
          refreshKey={contractRefreshKey}
          isVisible={activeTab === 'contracts'}
        />
      </div>

      {/* Modals */}
      {viewingArtifact && (
        <ArtifactPreviewModal
          title={viewingArtifact.title}
          content={viewingArtifact.content}
          agentName={viewingArtifact.agentName}
          generatedAt={viewingArtifact.generatedAt}
          onDownload={() => downloadArtifact(viewingArtifact.art)}
          isDownloading={downloadingId === viewingArtifact.art.id}
          onClose={() => setViewingArtifact(null)}
        />
      )}

      {isUploadModalOpen && project && (
        <UploadProjectDocumentModal
          projectId={project.id}
          projectName={project.name}
          onSuccess={() => {
            setIsUploadModalOpen(false);
            fetchData();
            showAlert({ title: 'Success', message: 'Document uploaded and indexed successfully.', variant: 'success' });
          }}
          onClose={() => setIsUploadModalOpen(false)}
        />
      )}

      {isWizardOpen && project && client && (
        <ContractWizard
          project={project}
          client={client}
          onGenerate={async (wizardConfig, letterheadFile) => {
            const request = { project_id: project.id, client_id: client.id, contract_config: wizardConfig };
            try {
              if (letterheadFile) await generateWithLetterhead(request, letterheadFile);
              else await generate(request);
              setIsWizardOpen(false);
              setContractRefreshKey(k => k + 1);
              showAlert({ title: 'Success', message: 'Contract compiled successfully.', variant: 'success' });
            } catch (err: any) {
              console.error(err);
              throw err;
            }
          }}
          onClose={() => setIsWizardOpen(false)}
        />
      )}
    </div>
  );
};
