import { create } from 'zustand';
import { authApi } from '../features/auth/api/api';
import type { User, Session } from '../features/auth/types/types';

interface AuthState {
  user: User | null;
  session: Session | null;
  permissions: string[];
  roles: any[];
  loading: boolean;
  setUser: (user: User | null) => void;
  setSession: (session: Session | null) => void;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  initialize: () => Promise<void>;
  fetchPermissions: () => Promise<void>;
  fetchRoles: () => Promise<void>;
  hasPermission: (permission: string) => boolean;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  session: null,
  permissions: [],
  roles: [],
  loading: true,
  setUser: (user) => set({ user }),
  setSession: (session) => {
    if (session) {
      localStorage.setItem('onboarding_session', JSON.stringify(session));
    } else {
      localStorage.removeItem('onboarding_session');
    }
    set({ session, user: session?.user ?? null });
    if (session) {
      get().fetchPermissions();
      get().fetchRoles();
    } else {
      set({ permissions: [], roles: [] });
    }
  },
  signIn: async (email, password) => {
    const data = await authApi.login(email, password);
    get().setSession(data.session);
  },
  signUp: async (email, password) => {
    const data = await authApi.signUp(email, password);
    if (data.session) {
      get().setSession(data.session);
    }
  },
  signOut: async () => {
    get().setSession(null);
  },
  fetchRoles: async () => {
    const { session } = get();
    if (!session) return;
    try {
      const myRoles = await authApi.fetchMyRoles(session.access_token);
      set({ roles: myRoles });
    } catch {}
  },
  fetchPermissions: async () => {
    const { session } = get();
    if (!session) return;
    try {
      const permissionsList = await authApi.fetchMyPermissions(session.access_token);
      set({ permissions: Array.isArray(permissionsList) ? permissionsList : [] });
    } catch {}
  },
  hasPermission: (permission: string) => {
    const { permissions, session } = get();
    if (!session || !permissions) return false;
    const hasGlobalAccess = permissions.some(p => p === 'admin' || p === 'access_control' || p === 'rbac.admin');
    return hasGlobalAccess || permissions.includes(permission);
  },
  initialize: async () => {
    set({ loading: true });
    try {
      const savedSession = localStorage.getItem('onboarding_session');
      if (!savedSession) {
        set({ loading: false, permissions: [], roles: [] });
        return;
      }
      const session = JSON.parse(savedSession) as Session;
      const userData = await authApi.fetchMe(session.access_token);
      set({ session, user: userData.user });
      await Promise.all([get().fetchPermissions(), get().fetchRoles()]);
    } catch {
      localStorage.removeItem('onboarding_session');
      set({ session: null, user: null, permissions: [], roles: [] });
    } finally {
      set({ loading: false });
    }
  },
}));
