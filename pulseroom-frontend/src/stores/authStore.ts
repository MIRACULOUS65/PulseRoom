import { create } from 'zustand';
import api from '@/lib/api';

interface User {
  id: string;
  email: string;
}

interface AuthState {
  user: User | null;
  accessToken: string | null;
  isLoading: boolean;
  setUser: (user: User | null) => void;
  setAccessToken: (token: string | null) => void;
  login: (email: string, password: string) => Promise<void>;
  signup: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  accessToken: null,
  isLoading: false,

  setUser: (user) => set({ user }),
  setAccessToken: (accessToken) => set({ accessToken }),

  signup: async (email, password) => {
    set({ isLoading: true });
    try {
      await api.post('/auth/signup', { email, password });
      // Auto-login after signup
      await get().login(email, password);
    } finally {
      set({ isLoading: false });
    }
  },

  login: async (email, password) => {
    set({ isLoading: true });
    try {
      const loginRes = await api.post('/auth/login', { email, password });
      set({ user: loginRes.data.user, accessToken: loginRes.data.accessToken });
      
      // We don't need a protected call here since login returns the user payload now
    } finally {
      set({ isLoading: false });
    }
  },

  logout: async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      set({ user: null, accessToken: null });
    }
  },
}));
