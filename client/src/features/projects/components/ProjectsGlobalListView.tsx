import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Briefcase, Plus, ExternalLink, Loader2, Calendar, Users, Search, Info, UploadCloud, Trash2 } from 'lucide-react';
import { useModal } from '../../../components/ui/Modal';
import { ProjectCreationModal } from './ProjectCreationModal';
import { UploadProjectDocumentModal } from './UploadProjectDocumentModal';
import { usePricingModels } from '../../pricing-configuration/hooks/usePricingModels';
import { projectsApi } from '../api/api';
import type { Project } from '../types/types';
import type { Client } from '../../clients/types/types';
import { PageHeader } from '../../../components/layout/PageHeader';

export const ProjectsGlobalListView = () => {
  const [projects, setProjects] = useState<Project[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [deletingProjectId, setDeletingProjectId] = useState<string | null>(null);
  const navigate = useNavigate();
  const { openModal, closeModal, alert } = useModal();
  const { models: pricingModels } = usePricingModels();

  const fetchData = async () => {
    try {
      const [projData, clientData] = await Promise.all([
        projectsApi.getProjects(),
        projectsApi.getClients()
      ]);

      setProjects(projData);
      setClients(clientData);
    } catch (error: any) {
      console.error("Failed to fetch projects", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleCreateProject = () => {
    if (clients.length === 0) {
      alert({ title: 'No Clients', message: 'Please register a client first.', variant: 'info' });
      return;
    }

    openModal(
      <ProjectCreationModal 
        clients={clients} 
        pricingModels={pricingModels}
        onConfirm={async (name, selectedClientId, description, startDate, endDate, pricingModelId) => {
          try {
            await projectsApi.createProject({ 
              client_id: selectedClientId, 
              name, 
              description, 
              start_date: startDate, 
              end_date: endDate,
              pricing_model_id: pricingModelId || undefined
            });
            fetchData();
            closeModal();
            alert({ title: 'Success', message: `Project "${name}" created.`, variant: 'success' });
          } catch (error: any) {
            alert({ title: 'Error', message: error.message || 'Failed to create project.', variant: 'error' });
          }
        }}
        onCancel={closeModal}
      />,
      { title: '', size: 'md' }
    );
  };

  const handleDeleteProject = (project: Project) => {
    openModal(
      <div className="flex flex-col gap-6">
        <p className="text-[var(--text-muted)] text-base">
          This will permanently delete <strong className="text-white">{project.name}</strong> and all associated data — including uploaded documents, generated artifacts, and files stored in the system.
        </p>
        <p className="text-red-400 text-sm font-medium">This action cannot be undone.</p>
        <div className="flex justify-end gap-3 mt-2">
          <button className="btn btn-secondary" onClick={closeModal}>Cancel</button>
          <button
            className="btn btn-danger"
            disabled={deletingProjectId === project.id}
            onClick={async () => {
              setDeletingProjectId(project.id);
              try {
                await projectsApi.deleteProject(project.id);
                closeModal();
                fetchData();
                alert({ title: 'Deleted', message: `Project "${project.name}" and all its data have been deleted.`, variant: 'success' });
              } catch (err: any) {
                alert({ title: 'Error', message: err.message || 'Failed to delete project.', variant: 'error' });
              } finally {
                setDeletingProjectId(null);
              }
            }}
          >
            {deletingProjectId === project.id ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
            Delete Project
          </button>
        </div>
      </div>,
      { title: '⚠️ Delete Project', size: 'sm' }
    );
  };

  const filteredProjects = projects.filter(p => 
    p.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
    p.client_name?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  if (loading) return <div className="flex justify-center p-10"><Loader2 className="animate-spin text-primary" size={48} /></div>;

  return (
    <div className="container">
      <PageHeader 
        title="Global Projects"
        description="A centralized view of all active projects across your client portfolio."
        icon={<Briefcase />}
        actions={[
          {
            label: 'Upload Document',
            icon: <UploadCloud size={18} />,
            onClick: () => setIsUploadModalOpen(true),
            variant: 'secondary',
          },
          {
            label: 'New Project',
            icon: <Plus size={18} />,
            onClick: handleCreateProject,
            permission: 'projects.manage'
          }
        ]}
      />

      <div className="glass p-4 mb-8 flex items-center gap-4 rounded-2xl">
        <Search size={22} className="text-primary opacity-70" />
        <input 
          type="text" 
          placeholder="Search projects or clients..." 
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full text-lg bg-transparent border-none text-white outline-none font-medium"
        />
      </div>

      {filteredProjects.length === 0 ? (
        <div className="glass glass-panel text-center p-10">
          <Briefcase size={48} className="text-muted mb-4 opacity-20" />
          <h3>No Projects Found</h3>
          <p className="text-muted">Start by creating a project from here or from a specific client page.</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
          {filteredProjects.map(project => (
            <div 
              key={project.id} 
              className="glass hover-glow flex flex-col justify-between p-5 cursor-pointer border-l-4 border-l-[var(--primary)] rounded-2xl gap-3"
              onClick={() => navigate(`/projects/${project.id}/upload`)}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <h3 className="m-0 text-[0.95rem] font-semibold truncate">{project.name}</h3>
                  <div className="flex items-center gap-1.5 text-xs text-muted mt-1">
                    <Calendar size={11} /> {new Date(project.created_at).toLocaleDateString()}
                  </div>
                </div>
                <div className={`badge shrink-0 text-[0.7rem] px-2 py-0.5 ${project.status === 'active' ? 'badge-primary' : 'badge-secondary'}`}>
                  {project.status.toUpperCase()}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 bg-[var(--surface)] py-1.5 px-3 rounded-lg border border-[var(--surface-border)] min-w-0 flex-1">
                  <Users size={13} className="text-primary shrink-0" />
                  <span className="text-[0.8rem] font-medium truncate">{project.client_name}</span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button 
                    className="btn btn-secondary p-1.5 bg-transparent" 
                    style={{ borderRadius: '8px', minHeight: 0, padding: '6px' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate(`/projects/${project.id}/details`);
                    }}
                    title="Project Details"
                  >
                    <Info size={15} />
                  </button>
                  <button
                    className="btn btn-secondary p-1.5 bg-transparent hover:bg-red-500/10 hover:text-red-400 hover:border-red-400/30 transition-colors"
                    style={{ borderRadius: '8px', minHeight: 0, padding: '6px' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteProject(project);
                    }}
                    title="Delete Project"
                  >
                    <Trash2 size={15} />
                  </button>
                  <button
                    className="btn btn-secondary p-1.5 bg-transparent"
                    style={{ borderRadius: '8px', minHeight: 0, padding: '6px' }}
                    title="Open Project"
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate(`/projects/${project.id}/upload`);
                    }}
                  >
                    <ExternalLink size={15} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {isUploadModalOpen && (
        <UploadProjectDocumentModal
          onSuccess={() => {
            setIsUploadModalOpen(false);
            alert({ title: 'Success', message: 'Document uploaded and indexed successfully.', variant: 'success' });
          }}
          onClose={() => setIsUploadModalOpen(false)}
        />
      )}
    </div>
  );
};
