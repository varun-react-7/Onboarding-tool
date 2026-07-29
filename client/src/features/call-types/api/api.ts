import { api } from '../../../lib/api';
import type { CallType, CallTypeParameter, TranscriptAnalysis } from '../types/types';

export const callTypesApi = {
  getCallTypes: () =>
    api.get<CallType[]>('/call_types/'),

  createCallType: (data: Partial<CallType>) =>
    api.post<CallType>('/call_types/', data),

  updateCallType: (id: string, data: Partial<CallType>) =>
    api.put<CallType>(`/call_types/${id}`, data),

  deleteCallType: (id: string) =>
    api.delete<void>(`/call_types/${id}`),

  getParameters: (cid: string) =>
    api.get<CallTypeParameter[]>(`/call_types/${cid}/parameters`),

  createParameter: (cid: string, data: Partial<CallTypeParameter>) =>
    api.post<CallTypeParameter>(`/call_types/${cid}/parameters`, data),

  updateParameter: (id: string, data: Partial<CallTypeParameter>) =>
    api.put<void>(`/call_types/parameters/${id}`, data),

  deleteParameter: (id: string) =>
    api.delete<void>(`/call_types/parameters/${id}`),

  getDocumentAnalysis: (documentId: string) =>
    api.get<TranscriptAnalysis | null>(`/call_types/analysis/document/${documentId}`),

  getProjectAnalyses: (projectId: string) =>
    api.get<TranscriptAnalysis[]>(`/call_types/analysis/project/${projectId}`),

  runAnalysis: (docId: string, projectId: string) =>
    api.post<void>(`/call_types/analysis/document/${docId}/run?project_id=${projectId}`, {})
};
