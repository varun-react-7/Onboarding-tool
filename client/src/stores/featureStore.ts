import { create } from 'zustand';
import { adminApi } from '../features/admin/api/api';
import type { FeatureFlag } from '../features/admin/types/types';

interface FeatureState {
  flags: FeatureFlag[];
  loading: boolean;
  fetchFlags: (accessToken: string) => Promise<void>;
  saveToggle: (flagId: string, isEnabled: boolean, accessToken: string) => Promise<void>;
  isEnabled: (key: string) => boolean;
}

export const useFeatureStore = create<FeatureState>((set, get) => ({
  flags: [],
  loading: false,

  fetchFlags: async (_accessToken) => {
    set({ loading: true });
    try {
      const data = await adminApi.getFlags();
      set({ flags: data });
    } catch {
      // Ignored gracefully
    } finally {
      set({ loading: false });
    }
  },

  saveToggle: async (flagId, isEnabled, _accessToken) => {
    await adminApi.toggleFlag(flagId, isEnabled);
  },

  isEnabled: (key) => {
    const { flags, loading } = get();
    if (loading) return false;
    const flag = flags.find((f) => f.key === key);
    return flag?.is_enabled ?? false;
  },
}));
