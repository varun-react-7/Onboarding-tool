import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Briefcase, Trash2, Plus, ExternalLink, Loader2, Calendar, Info, UploadCloud } from 'lucide-react';
import { PermissionGate } from '../../../components/auth/PermissionGate';
import { useModal } from '../../../components/ui/Modal';
import { ProjectCreationModal } from './ProjectCreationModal';
import { UploadProjectDocumentModal } from './UploadProjectDocumentModal';
import { usePricingModels } from '../../pricing-configuration/hooks/usePricingModels';
import { projectsApi } from '../api/api';
import type { Project } from '../types/types';
import { PageHeader } from '../../../components/layout/PageHeader';

export const ProjectsListView = () => {
  const { clientId } = useParams();
  const [projects, setProjects] = useState<Project[]>([]);
  const [clientName, setClientName] = useState('Client');
  const [loading, setLoading] = useState(true);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const navigate = useNavigate();
  const { openModal, closeModal, alert, confirm } = useModal();
  const { models: pricingModels } = usePricingModels();

  useEffect(() => {
    const fetchData = async () => {
      if (!clientId) return;
      try {
        const [clientData, projectsData] = await Promise.all([
          projectsApi.getClient(clientId),
          projectsApi.getClientProjects(clientId)
        ]);
        
        setClientName(clientData.name);
        setProjects(projectsData);
      } catch (error: any) {
        console.error("Failed to fetch data", error);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [clientId]);

  const deleteProject = async (id: string, name: string) => {
    confirm({
      title: 'Delete Project',
      message: `Are you sure you want to delete project "${name}"? This will remove all associated documents and artifacts.`,
      variant: 'danger',
      onConfirm: async () => {
        try {
          await projectsApi.deleteProject(id);
          setProjects(prev => prev.filter(p => p.id !== id));
        } catch (error: any) {
          alert({ title: 'Error', message: error.message || 'Failed to delete project.', variant: 'error' });
        }
      }
    });
  };

  const createProject = () => {
    openModal(
      <ProjectCreationModal 
        clients={[]} 
        initialClientId={clientId}
        pricingModels={pricingModels}
        onConfirm={async (name, selectedClientId, description, startDate, endDate, pricingModelId) => {
          try {
            const res = await projectsApi.createProject({ 
              client_id: selectedClientId, 
              name, 
              description, 
              start_date: startDate, 
              end_date: endDate,
              pricing_model_id: pricingModelId || undefined
            });
            setProjects(prev => [res.data, ...prev]);
            closeModal();
            alert({ title: 'Success', message: `Project "${name}" created.`, variant: 'success' });
          } catch (error: any) {
            alert({ title: 'Error', message: error.message || 'Failed to create project.', variant: 'error' });
          }
        }}
        onCancel={closeModal}
      />,
      { title: '', size: 'sm' }
    );
  };

  if (loading) return <div className="flex justify-center p-10"><Loader2 className="animate-spin text-primary" size={48} /></div>;

  return (
    <div className="container">
      <PageHeader 
        title={`Projects for ${clientName}`}
        description="Select a project to manage documents and generate AI artifacts."
        icon={<Briefcase />}
        breadcrumbs={[
          { label: 'Clients', onClick: () => navigate('/clients') },
          { label: clientName, active: true }
        ]}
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
            onClick: createProject,
            permission: 'projects.manage'
          }
        ]}
      />

      {projects.length === 0 ? (
        <div className="glass glass-panel text-center p-10">
          <Briefcase size={48} className="text-muted mb-4 opacity-20" />
          <h3>No Projects Yet</h3>
          <p className="text-muted mb-6">Create your first project for {clientName} to start the onboarding flow.</p>
          <button onClick={createProject} className="btn btn-primary">Create Project</button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {projects.map(project => (
            <div key={project.id} className="glass glass-card hover-glow p-6 cursor-pointer" onClick={() => navigate(`/projects/${project.id}/upload`)}>
              <div className="flex justify-between items-start mb-4">
                <div className="bg-[var(--surface)] p-3 rounded-lg text-[var(--primary)]">
                  <Briefcase size={24} />
                </div>
                <div className="flex gap-2">
                  <button 
                    onClick={(e) => { e.stopPropagation(); navigate(`/projects/${project.id}/details`); }}
                    className="bg-transparent border-none text-[var(--primary)] cursor-pointer opacity-80 hover:opacity-100"
                    title="Project Details"
                  >
                    <Info size={18} />
                  </button>
                  <PermissionGate permission="projects.manage">
                    <button 
                      onClick={(e) => { e.stopPropagation(); deleteProject(project.id, project.name); }}
                      className="bg-transparent border-none text-rose-500 cursor-pointer opacity-60 hover:opacity-100"
                      title="Delete Project"
                    >
                      <Trash2 size={18} />
                    </button>
                  </PermissionGate>
                </div>
              </div>
              <h3 className="m-0 mb-2">{project.name}</h3>
              <p className="text-muted text-sm line-clamp-2 min-h-[2.5rem] m-0 mb-6">
                {project.description || 'No description provided.'}
              </p>
              <div className="flex justify-between items-center pt-4 border-t border-[var(--surface-border)]">
                <span className="text-xs text-muted flex items-center gap-1">
                  <Calendar size={12} /> {new Date(project.created_at).toLocaleDateString()}
                </span>
                <span className="text-primary text-sm font-medium flex items-center gap-1">
                  Open Project <ExternalLink size={14} />
                </span>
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
