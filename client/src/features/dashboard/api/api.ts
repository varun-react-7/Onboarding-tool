import { api } from '../../../lib/api';
import type { DashboardStats, DetailedArtifactTrace } from '../types/types';

export const dashboardApi = {
  getDashboardStats: () =>
    api.get<DashboardStats>('/system/observability/dashboard-stats'),

  getDetailedArtifacts: () =>
    api.get<DetailedArtifactTrace[]>('/artifacts/history/detailed/'),

  getArtifactHistory: (page?: number, limit?: number) => {
    const params = new URLSearchParams();
    if (page !== undefined) params.set('page', String(page));
    if (limit !== undefined) params.set('limit', String(limit));
    const qs = params.toString();
    return api.get<any>(`/artifacts/history/${qs ? '?' + qs : ''}`);
  }
};
