import { api } from '../../../lib/api';
import type { ValidationProjectResults } from '../types';

export const validationApi = {
  runAudit: (projectId: string) =>
    api.post<any>(`/validation/project/${projectId}/run?background=true`),

  getJobStatus: (jobId: string) =>
    api.get<any>(`/jobs/${jobId}`),

  getProjectResults: (projectId: string, latestOnly = true) =>
    api.get<ValidationProjectResults>(
      `/validation/project/${projectId}/results?latest_only=${latestOnly}`
    ),

  getConfigs: () => api.get<any[]>('/validation/configs/'),

  createConfig: (data: any) => api.post<any>('/validation/configs/', data),

  updateConfig: (id: string, data: any) =>
    api.put<any>(`/validation/configs/${id}`, data),

  deleteConfig: (id: string) => api.delete<any>(`/validation/configs/${id}`),
};
