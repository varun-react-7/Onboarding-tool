import { api } from '../../../lib/api';
import type { SystemPrompt } from '../types/types';

export const systemPromptsApi = {
  getPrompts: (page?: number, limit?: number) =>
    api.get<any>(
      (page !== undefined && limit !== undefined)
        ? `/system_prompts/?page=${page}&limit=${limit}`
        : '/system_prompts/'
    ),

  updatePrompt: (id: string, prompt: string) =>
    api.put<SystemPrompt>(`/system_prompts/${id}`, { prompt })
};
