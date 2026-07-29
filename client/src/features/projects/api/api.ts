import { api } from '../../../lib/api';
import type { Project, AppDocument, Template, ImpactAnalysis } from '../types/types';

export const projectsApi = {
  getProject: (id: string) =>
    api.get<Project>(`/projects/${id}`),

  getProjects: () =>
    api.get<Project[]>('/projects/'),

  getClientProjects: (clientId: string) =>
    api.get<Project[]>(`/projects/client/${clientId}`),

  createProject: (data: Partial<Project>) =>
    api.post<any>('/projects/', data),

  updateProject: (id: string, data: Partial<Project>) =>
    api.patch<Project>(`/projects/${id}`, data),

  deleteProject: (id: string) =>
    api.delete<void>(`/projects/${id}`),

  getProjectDocuments: (projectId: string) =>
    api.get<AppDocument[]>(`/projects/${projectId}/documents`),

  getTemplates: (page?: number, limit?: number) => {
    const finalPath = (page !== undefined && limit !== undefined)
      ? `/document_templates/?page=${page}&limit=${limit}`
      : '/document_templates/';
    return api.get<any>(finalPath);
  },

  createTemplate: (data: Partial<Template>) =>
    api.post<Template>('/document_templates/', data),

  updateTemplate: (id: string, data: Partial<Template>) =>
    api.put<Template>(`/document_templates/${id}`, data),

  deleteTemplate: (id: string) =>
    api.delete<void>(`/document_templates/${id}`),

  getProjectArtifacts: (projectId: string, page?: number, limit?: number) => {
    const params = new URLSearchParams();
    if (page !== undefined) params.set('page', String(page));
    if (limit !== undefined) params.set('limit', String(limit));
    const qs = params.toString();
    return api.get<any>(`/artifacts/project/${projectId}${qs ? '?' + qs : ''}`);
  },

  getArtifactHistory: (page?: number, limit?: number) => {
    const params = new URLSearchParams();
    if (page !== undefined) params.set('page', String(page));
    if (limit !== undefined) params.set('limit', String(limit));
    const qs = params.toString();
    return api.get<any>(`/artifacts/history/${qs ? '?' + qs : ''}`);
  },

  getArtifactContent: (id: string) =>
    api.get<{ content: string }>(`/artifacts/${id}/content`),

  generateArtifact: (data: any) =>
    api.post<any>('/artifacts/generate/?background=true', data),

  getImpactAnalysisDocumentTypes: (projectId: string) =>
    api.get<string[]>(`/impact-analysis/project/${projectId}/document-types`),

  getLatestImpactAnalysis: (projectId: string) =>
    api.get<ImpactAnalysis | null>(`/impact-analysis/project/${projectId}/latest`),

  analyzeImpact: (data: any) =>
    api.post<any>('/impact-analysis/analyze', data),

  decideImpactAnalysis: (id: string, data: any) =>
    api.put<ImpactAnalysis>(`/impact-analysis/${id}/decide`, data),

  getSystemSettings: () =>
    api.get<any[]>('/system/settings/'),

  updateSystemSettings: (setting: any) =>
    api.post<any>('/system/settings/', setting),

  getSystemPrompts: () =>
    api.get<any[]>('/system_prompts/'),

  updateSystemPrompt: (id: string, data: any) =>
    api.put<any>(`/system_prompts/${id}`, data),

  getAgents: () =>
    api.get<any[]>('/agents/'),

  getClient: (clientId: string) =>
    api.get<any>(`/clients/${clientId}`),

  getClients: () =>
    api.get<any[]>('/clients/'),

  createClient: (data: any) =>
    api.post<any>('/clients/', data),

  uploadFile: (clientId: string, projectId: string, formData: FormData) =>
    api.post<any>(`/clients/${clientId}/upload?project_id=${projectId}`, formData),

  uploadProjectDocument: (projectId: string, formData: FormData) =>
    api.post<any>(`/projects/${projectId}/upload-document`, formData),

  getJobStatus: (jobId: string) =>
    api.get<any>(`/jobs/${jobId}`),
};
