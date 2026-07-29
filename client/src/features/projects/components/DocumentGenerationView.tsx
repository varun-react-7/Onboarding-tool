import { useState, useEffect } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { CheckCircle2, Loader2, ChevronRight } from 'lucide-react';
import { projectsApi } from '../api/api';
import { useModal } from '../../../components/ui/Modal';
import { ArtifactPreviewModal } from '../../../components/ui/ArtifactPreviewModal';
import { useAuthStore } from '../../../stores/authStore';

// Wizard Steps
import { Step1ClientDetails } from './wizard/Step1ClientDetails';
import { Step2ProjectDetails } from './wizard/Step2ProjectDetails';
import { Step3DataUpload } from './wizard/Step3DataUpload';
import { Step3TranscriptAnalysis } from './wizard/Step3TranscriptAnalysis';
import { Step4DocumentGeneration } from './wizard/Step4DocumentGeneration';
import { Step5AIValidation } from './wizard/Step5AIValidation';

export const DocumentGenerationView = () => {
  const { projectId: urlProjectId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { alert: showAlert } = useModal();

  const fromUpload = location.state?.fromUpload;

  // Shared State
  const [currentStep, setCurrentStep] = useState(() => {
    if (fromUpload) return 4;
    return urlProjectId ? 5 : 1;
  });
  const [clientId, setClientId] = useState<string | null>(null);
  const [projectId, setProjectId] = useState<string | null>(urlProjectId || null);
  const [clientName, setClientName] = useState('Client');
  const [projectName, setProjectName] = useState('Project');

  // Doc Generation State
  const [docTypes, setDocTypes] = useState<any[]>([]);
  const [docStatuses, setDocStatuses] = useState<Record<string, string>>({});
  const [generatedContents, setGeneratedContents] = useState<Record<string, string>>({});
  const [generatedArtifactIds, setGeneratedArtifactIds] = useState<Record<string, string>>({});
  const [viewingDoc, setViewingDoc] = useState<{ title: string; content: string } | null>(null);
  const [documents, setDocuments] = useState<any[]>([]);
  const [changeSummaries, setChangeSummaries] = useState<Record<string, any>>({});

  const [loading, setLoading] = useState(!!urlProjectId);

  const fetchDocuments = async (projId: string) => {
    try {
      const docs = await projectsApi.getProjectDocuments(projId);
      setDocuments(docs);
    } catch (error) {
      console.error('Failed to fetch documents', error);
    }
  };

  useEffect(() => {
    const fetchData = async () => {
      try {
        if (!projectId) return;

        const projectData = await projectsApi.getProject(projectId);
        setClientId(projectData.client_id);
        setProjectName(projectData.name);
        setClientName(projectData.client_name || '');

        const templates = await projectsApi.getTemplates();
        setDocTypes(templates);

        await fetchDocuments(projectId);

        const statuses: Record<string, string> = {};
        templates.forEach((doc: any) => {
          statuses[doc.name] = 'ready';
        });
        setDocStatuses(statuses);
      } catch (error) {
        console.error('Failed to fetch data', error);
      } finally {
        setLoading(false);
      }
    };

    if (projectId) fetchData();
  }, [projectId]);

  const handleGenerate = async (name: string, options?: { force_scratch?: boolean; is_validation_regeneration?: boolean }) => {
    const docType = docTypes.find(d => d.name === name);
    if (!docType?.agent_id) {
      showAlert({
        title: 'Missing Agent',
        message: `Please go to the "Documents" tab and assign an AI Agent to "${name}" before generating.`,
        variant: 'info',
      });
      return;
    }

    if (docStatuses[name] === 'generating') return;

    setDocStatuses(prev => ({ ...prev, [name]: 'generating' }));

    try {
      const response = await projectsApi.generateArtifact({
        document_type: name,
        project_id: projectId,
        force_scratch: options?.force_scratch || false,
        is_validation_regeneration: options?.is_validation_regeneration || false,
      });

      const jobId = response.job_id;
      if (!jobId) {
        throw new Error('No tracking ID (job_id) returned from the server.');
      }

      // Poll every 3 seconds for completion
      const pollInterval = 3000;
      const maxAttempts = 400; // 20 minutes limit (1200 seconds / 3)
      let attempt = 0;

      const pollJob = async (): Promise<any> => {
        if (attempt >= maxAttempts) {
          throw new Error('Generation timed out. The document is still generating in the background. Please check the history tab later.');
        }
        attempt++;

        const job = await projectsApi.getJobStatus(jobId);
        if (job.status === 'completed') {
          return job.result;
        } else if (job.status === 'failed') {
          throw new Error(job.error || 'The background generation job failed.');
        } else {
          // job.status is 'pending' or 'processing'
          await new Promise(resolve => setTimeout(resolve, pollInterval));
          return pollJob();
        }
      };

      const result = await pollJob();

      setGeneratedContents(prev => ({ ...prev, [name]: result.content }));
      if (result.artifact_id) {
        setGeneratedArtifactIds(prev => ({ ...prev, [name]: result.artifact_id }));
      }
      if (result.change_summary) {
        setChangeSummaries(prev => ({ ...prev, [name]: result.change_summary }));
      }
      setDocStatuses(prev => ({ ...prev, [name]: 'done' }));
    } catch (error: any) {
      console.error('Generation failed:', error);
      setDocStatuses(prev => ({ ...prev, [name]: 'ready' }));
      showAlert({
        title: 'Generation Failed',
        message: error.message || `Failed for ${name}. Ensure your AI Agent has a valid API key in settings.`,
        variant: 'error',
      });
    }
  };

  const handleGenerateAll = async () => {
    const readyDocs = docTypes.filter(doc => docStatuses[doc.name] === 'ready');
    for (const doc of readyDocs) {
      if (!doc.agent_id) continue;
      await handleGenerate(doc.name);
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  };

  const handleDownload = async (name: string) => {
    const artifactId = generatedArtifactIds[name];
    if (artifactId) {
      try {
        // Use the auth store (same source as api.ts) to get the access token
        const { session } = useAuthStore.getState();
        const token = session?.access_token ?? '';

        const response = await fetch(`${import.meta.env.VITE_API_BASE_URL}/artifacts/${artifactId}/download`, {
          headers: {
            'Authorization': `Bearer ${token}`,
          },
        });

        if (!response.ok) {
          let errorMessage = 'Failed to download document.';
          try {
            const errorData = await response.json();
            errorMessage = errorData.detail || errorData.message || errorMessage;
          } catch (_) {
            // response was not JSON (e.g. HTML error page)
          }
          throw new Error(errorMessage);
        }

        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const timestamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
        const safeClientName = clientName.replace(/\s+/g, '_');
        const safeDocName = name.replace(/\s+/g, '_');
        a.download = `${safeClientName}_${safeDocName}_${timestamp}.pdf`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      } catch (error: any) {
        console.error('Download failed', error);
        showAlert({ title: 'Error', message: error.message || 'Failed to download document.', variant: 'error' });
      }
    } else {
      const content = generatedContents[name];
      if (!content) return;

      const blob = new Blob([content], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;

      const timestamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
      const safeClientName = clientName.replace(/\s+/g, '_');
      const safeDocName = name.replace(/\s+/g, '_');

      a.download = `${safeClientName}_${safeDocName}_${timestamp}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
  };

  /**
   * Called by Step5AIValidation when a low-score artifact's "Regenerate" button is clicked.
   * Triggers validation-aware regeneration, then navigates back to the docs step.
   */
  const handleValidationRegenerate = async (artifactType: string) => {
    setCurrentStep(5);
    await handleGenerate(artifactType, { is_validation_regeneration: true });
  };

  if (loading)
    return (
      <div className="flex justify-center p-10">
        <Loader2 className="animate-spin text-primary" size={48} />
      </div>
    );

  return (
    <>
      {/* Document Preview Modal */}
      {viewingDoc && (
        <ArtifactPreviewModal
          title={viewingDoc.title}
          content={viewingDoc.content}
          onDownload={() => handleDownload(viewingDoc.title)}
          onClose={() => setViewingDoc(null)}
        />
      )}

      <div className="container animate-fade-in flex flex-col items-center">

        {/* Breadcrumbs */}
        <div className="flex items-center gap-2 mb-6 text-sm text-muted w-full max-w-[1000px]">
          <span className="cursor-pointer hover:text-primary" onClick={() => navigate('/clients')}>
            Clients
          </span>
          <ChevronRight size={14} />
          {clientId && (
            <>
              <span
                className="cursor-pointer hover:text-primary"
                onClick={() => navigate(`/clients/${clientId}/projects`)}
              >
                {clientName}
              </span>
              <ChevronRight size={14} />
            </>
          )}
          <span className="text-primary font-medium">{projectName}</span>
        </div>

        {/* Progress Wizard */}
        <div className="wizard-steps w-full max-w-[1000px] mb-12">
          {['CLIENT DETAILS', 'PROJECT DETAILS', 'DATA UPLOAD', 'TRANSCRIPT ANALYSIS', 'GENERATE DOCS', 'AI VALIDATION'].map(
            (label, idx) => (
              <div
                key={label}
                className={`wizard-step ${currentStep > idx + 1 ? 'active' : currentStep === idx + 1 ? 'active' : ''}`}
              >
                <div className="wizard-circle">
                  {currentStep > idx + 1 ? <CheckCircle2 size={24} /> : idx + 1}
                </div>
                <span>{label}</span>
              </div>
            )
          )}
        </div>

        {/* Step Components */}
        {currentStep === 1 && (
          <Step1ClientDetails
            onSuccess={(id, name) => {
              setClientId(id);
              setClientName(name);
              setCurrentStep(2);
            }}
          />
        )}

        {currentStep === 2 && clientId && (
          <Step2ProjectDetails
            clientId={clientId}
            clientName={clientName}
            onSuccess={(id, name) => {
              setProjectId(id);
              setProjectName(name);
              setCurrentStep(3);
              navigate(`/projects/${id}/generate`, { replace: true });
            }}
            onBack={() => setCurrentStep(1)}
          />
        )}

        {currentStep === 3 && projectId && clientId && (
          <Step3DataUpload
            projectId={projectId}
            clientId={clientId}
            onSuccess={async () => {
              await fetchDocuments(projectId);
              setCurrentStep(4);
            }}
          />
        )}

        {currentStep === 4 && projectId && clientId && (
          <Step3TranscriptAnalysis
            projectId={projectId}
            clientId={clientId}
            documents={documents}
            onNext={() => setCurrentStep(5)}
            onBack={() => setCurrentStep(3)}
          />
        )}

        {currentStep === 5 && (
          <Step4DocumentGeneration
            docTypes={docTypes}
            docStatuses={docStatuses}
            generatedContents={generatedContents}
            changeSummaries={changeSummaries}
            documents={documents}
            projectId={projectId ?? undefined}
            onGenerate={handleGenerate}
            onGenerateAll={handleGenerateAll}
            onViewDoc={(title, content) => setViewingDoc({ title, content })}
            onDownload={handleDownload}
            onValidate={() => setCurrentStep(6)}
          />
        )}

        {currentStep === 6 && projectId && (
          <Step5AIValidation
            projectId={projectId}
            projectName={projectName}
            onBack={() => setCurrentStep(5)}
            onRegenerate={handleValidationRegenerate}
          />
        )}
      </div>
    </>
  );
};
