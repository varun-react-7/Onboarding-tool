import { api } from '../../../lib/api';
import type { User, Session, Agent } from '../types/types';

export const authApi = {
  login: (email: string, password: string) =>
    api.post<{ session: Session }>('/auth/login', { email, password }),

  signUp: (email: string, password: string) =>
    api.post<{ session: Session }>('/auth/signup', { email, password }),

  fetchMe: (accessToken?: string) =>
    api.get<{ user: User }>('/auth/me', accessToken ? { headers: { 'Authorization': `Bearer ${accessToken}` } } : undefined),

  fetchMyRoles: (accessToken?: string) =>
    api.get<any[]>('/rbac/me/roles', accessToken ? { headers: { 'Authorization': `Bearer ${accessToken}` } } : undefined),

  fetchMyPermissions: (accessToken?: string) =>
    api.get<any[]>('/rbac/me/permissions', accessToken ? { headers: { 'Authorization': `Bearer ${accessToken}` } } : undefined),

  getAgents: (page?: number, limit?: number) =>
    api.get<any>(
      (page !== undefined && limit !== undefined)
        ? `/agents/?page=${page}&limit=${limit}`
        : '/agents/'
    ),

  deleteAgent: (id: string) =>
    api.delete<void>(`/agents/${id}`),

  createAgent: (agentData: Partial<Agent>) =>
    api.post<Agent>('/agents/', agentData),

  updateAgent: (id: string, agentData: Partial<Agent>) =>
    api.put<Agent>(`/agents/${id}`, agentData)
};
