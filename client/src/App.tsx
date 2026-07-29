import React, { useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { SettingsView } from './features/auth/components/SettingsView';
import { ClientRegistrationView } from './features/clients/components/ClientRegistrationView';
import { ClientsListView } from './features/clients/components/ClientsListView';
import { DataUploadView } from './features/clients/components/DataUploadView';
import { DocumentGenerationView } from './features/projects/components/DocumentGenerationView';
import { GenerationConfigView } from './features/projects/components/GenerationConfigView';
import { DocumentTemplatesView } from './features/projects/components/DocumentTemplatesView';
import { ProjectsListView } from './features/projects/components/ProjectsListView';
import { ValidationConfigView } from './features/validation/components/ValidationConfigView';
import { HistoryView } from './features/projects/components/HistoryView';
import { DashboardView } from './features/dashboard/components/DashboardView';
import { AccessControlPage } from './features/access-control/AccessControlPage';
import { LoginView } from './features/auth/components/LoginView';
import { ProjectDetailsView } from './features/projects/components/ProjectDetailsView';
import { FeatureControlPage } from './features/admin/components/FeatureControlPage';
import { SystemPromptsView } from './features/system-prompts/components/SystemPromptsView';
import { CallTypesView } from './features/call-types/components/CallTypesView';
import { CallHistoryView } from './features/call-types/components/CallHistoryView';
import { useAuthStore } from './stores/authStore';
import { useFeatureStore } from './stores/featureStore';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { AppLayout } from './components/layout/AppLayout';
import { PermissionGate } from './components/auth/PermissionGate';
import { ModalRoot } from './components/ui/Modal';
import { ProjectsGlobalListView } from './features/projects/components/ProjectsGlobalListView';
import { FeatureGate } from './components/common/FeatureGate';
import { NoAccessMessage } from './components/common/NoAccessMessage';
import { ContractConfigView } from './features/contracts/config/ContractConfigView';


const RedirectToAvailable: React.FC = () => {
  const permissions = useAuthStore((state) => state.permissions);
  
  if (permissions.includes('clients.view')) return <Navigate to="/clients" replace />;
  if (permissions.includes('projects.view')) return <Navigate to="/projects" replace />;
  if (permissions.includes('history.view')) return <Navigate to="/history" replace />;
  
  return (
    <div className="p-10 text-center">
      <div className="text-muted mb-4">You do not have access to any modules.</div>
      <div className="text-sm text-slate-500">Please contact an administrator to assign roles to your account.</div>
    </div>
  );
};

const App: React.FC = () => {
  const { initialize, session, loading } = useAuthStore();
  const fetchFlags = useFeatureStore((state) => state.fetchFlags);

  useEffect(() => {
    initialize();
  }, []);


  // Fetch feature flags once we have a valid session
  useEffect(() => {
    if (session?.access_token && !loading) {
      // Fetch the global master switches
      fetchFlags(session.access_token);
    }
  }, [session?.access_token, loading, fetchFlags]);

  if (loading) {
    return (
      <div className="h-screen flex flex-col items-center justify-center bg-[#020617] text-white">
        <div className="animate-spin w-10 h-10 border-3 border-sky-500/20 border-t-sky-500 rounded-full mb-6"></div>
        <p className="text-slate-400 text-sm font-medium">Initializing system...</p>
      </div>
    );
  }

  return (
    <Router>
      <ModalRoot />
      <Routes>
        <Route path="/login" element={<LoginView />} />
        <Route
          path="/*"
          element={
            <ProtectedRoute>
              <AppLayout>
                <Routes>
                  <Route 
                    path="/" 
                    element={
                      <FeatureGate feature="dashboard" fallback={<NoAccessMessage title="Dashboard Disabled" />}>
                        <PermissionGate permission="dashboard.view" fallback={<RedirectToAvailable />}>
                          <DashboardView />
                        </PermissionGate>
                      </FeatureGate>
                    } 
                  />
                  <Route 
                    path="/clients" 
                    element={
                      <FeatureGate feature="clients" fallback={<NoAccessMessage title="Clients Disabled" />}>
                        <PermissionGate permission="clients.view" fallback={<Navigate to="/history" replace />}>
                          <ClientsListView />
                        </PermissionGate>
                      </FeatureGate>
                    } 
                  />
                  <Route 
                    path="/settings" 
                    element={
                      <FeatureGate feature="ai_agent" fallback={<NoAccessMessage title="AI Agent Disabled" />}>
                        <PermissionGate permission="settings.ai.manage" fallback={<Navigate to="/" replace />}>
                          <SettingsView />
                        </PermissionGate>
                      </FeatureGate>
                    } 
                  />
                  <Route 
                    path="/templates" 
                    element={
                      <FeatureGate feature="documents_types" fallback={<NoAccessMessage title="Document Types Disabled" />}>
                        <PermissionGate permission="documents.templates.view" fallback={<Navigate to="/" replace />}>
                          <DocumentTemplatesView />
                        </PermissionGate>
                      </FeatureGate>
                    } 
                  />
                  <Route 
                    path="/generation-config" 
                    element={
                      <FeatureGate feature="documents_types" fallback={<NoAccessMessage title="Document Types Disabled" />}>
                        <PermissionGate permission="documents.templates.view" fallback={<Navigate to="/" replace />}>
                          <GenerationConfigView />
                        </PermissionGate>
                      </FeatureGate>
                    } 
                  />
                  <Route 
                    path="/validation-config" 
                    element={
                      <FeatureGate feature="validation_config" fallback={<NoAccessMessage title="Validation Disabled" />}>
                        <PermissionGate permission="validation.config.view" fallback={<Navigate to="/" replace />}>
                          <ValidationConfigView />
                        </PermissionGate>
                      </FeatureGate>
                    } 
                  />
                  <Route 
                    path="/clients/new" 
                    element={
                      <FeatureGate feature="new_client" fallback={<NoAccessMessage title="Registration Disabled" />}>
                        <PermissionGate permission="clients.manage" fallback={<Navigate to="/clients" replace />}>
                          <ClientRegistrationView />
                        </PermissionGate>
                      </FeatureGate>
                    } 
                  />
                  <Route 
                    path="/projects" 
                    element={
                      <FeatureGate feature="projects" fallback={<NoAccessMessage title="Projects Disabled" />}>
                        <PermissionGate permission="projects.view" fallback={<Navigate to="/clients" replace />}>
                          <ProjectsGlobalListView />
                        </PermissionGate>
                      </FeatureGate>
                    } 
                  />
                  <Route 
                    path="/clients/:clientId/projects" 
                    element={
                      <FeatureGate feature="projects" fallback={<NoAccessMessage title="Projects Disabled" />}>
                        <PermissionGate permission="projects.view" fallback={<Navigate to="/clients" replace />}>
                          <ProjectsListView />
                        </PermissionGate>
                      </FeatureGate>
                    } 
                  />
                  <Route 
                    path="/projects/:projectId/upload" 
                    element={
                      <FeatureGate feature="clients" fallback={<NoAccessMessage title="Access Disabled" />}>
                        <PermissionGate permission="clients.manage" fallback={<Navigate to="/clients" replace />}>
                          <DataUploadView />
                        </PermissionGate>
                      </FeatureGate>
                    } 
                  />
                  <Route 
                    path="/projects/:projectId/generate" 
                    element={
                      <FeatureGate feature="projects" fallback={<NoAccessMessage title="Generation Disabled" />}>
                        <PermissionGate permission="clients.manage" fallback={<Navigate to="/clients" replace />}>
                          <DocumentGenerationView />
                        </PermissionGate>
                      </FeatureGate>
                    } 
                  />
                  <Route 
                    path="/projects/:projectId/details" 
                    element={
                      <FeatureGate feature="projects" fallback={<NoAccessMessage title="Details Disabled" />}>
                        <PermissionGate permission="projects.view" fallback={<Navigate to="/projects" replace />}>
                          <ProjectDetailsView />
                        </PermissionGate>
                      </FeatureGate>
                    } 
                  />
                  <Route 
                    path="/contract-config" 
                    element={
                      <FeatureGate feature="contract_configuration" fallback={<NoAccessMessage title="Contract Config Disabled" />}>
                        <PermissionGate permission="contracts.config.manage" fallback={<Navigate to="/" replace />}>
                          <ContractConfigView />
                        </PermissionGate>
                      </FeatureGate>
                    } 
                  />
                  <Route 
                    path="/history" 
                    element={
                      <FeatureGate feature="history" fallback={<NoAccessMessage title="History Disabled" />}>
                        <PermissionGate permission="history.view" fallback={<Navigate to="/" replace />}>
                          <HistoryView />
                        </PermissionGate>
                      </FeatureGate>
                    } 
                  />
                  <Route 
                    path="/access-control" 
                    element={
                      <PermissionGate permission="access_control" fallback={<Navigate to="/" replace />}>
                        <AccessControlPage />
                      </PermissionGate>
                    } 
                  />
                  <Route 
                    path="/feature-control" 
                    element={
                      <PermissionGate permission="access_control" fallback={<Navigate to="/" replace />}>
                        <FeatureControlPage />
                      </PermissionGate>
                    } 
                  />
                  <Route 
                    path="/system-prompts" 
                    element={
                      <FeatureGate feature="enable_system_prompts_ui" fallback={<NoAccessMessage title="System Prompts Disabled" />}>
                        <PermissionGate permission="settings.prompts.manage" fallback={<Navigate to="/" replace />}>
                          <SystemPromptsView />
                        </PermissionGate>
                      </FeatureGate>
                    } 
                  />
                  <Route 
                    path="/call-types" 
                    element={
                      <FeatureGate feature="call_types" fallback={<NoAccessMessage title="Call Types Disabled" />}>
                        <PermissionGate permission="call_types.manage" fallback={<Navigate to="/" replace />}>
                          <CallTypesView />
                        </PermissionGate>
                      </FeatureGate>
                    } 
                  />
                  <Route 
                    path="/call-history" 
                    element={
                      <FeatureGate feature="call_types" fallback={<NoAccessMessage title="Call Types Disabled" />}>
                        <PermissionGate permission="call_types.view" fallback={<Navigate to="/" replace />}>
                          <CallHistoryView />
                        </PermissionGate>
                      </FeatureGate>
                    } 
                  />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </AppLayout>
            </ProtectedRoute>
          }
        />
      </Routes>
    </Router>
  );
};

export default App;

