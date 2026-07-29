import { api } from '../../../lib/api';
import type { Client } from '../types/types';

export const clientsApi = {
  getClients: () =>
    api.get<Client[]>('/clients/'),

  createClient: (data: Partial<Client>) =>
    api.post<{ data: { id: string } }>('/clients/', data),

  updateClient: (id: string, data: Partial<Client>) =>
    api.patch<void>(`/clients/${id}`, data),

  deleteClient: (id: string) =>
    api.delete<void>(`/clients/${id}`),

  getProject: (projectId: string) =>
    api.get<any>(`/projects/${projectId}`),

  createProject: (data: { client_id: string; name: string; description?: string; start_date: string; end_date: string; pricing_model_id?: string | null }) =>
    api.post<{ data: { id: string } }>('/projects/', data),

  uploadFile: (clientId: string, projectId: string, formData: FormData) =>
    api.post<any>(`/clients/${clientId}/upload?project_id=${projectId}`, formData)
};
