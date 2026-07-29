import { api } from '../../../lib/api';
import type { FeatureFlag } from '../types/types';

export const adminApi = {
  getFlags: () =>
    api.get<FeatureFlag[]>('/features'),

  toggleFlag: (flagId: string, isEnabled: boolean) =>
    api.post<void>('/features/toggle', { flag_id: flagId, is_enabled: isEnabled })
};
