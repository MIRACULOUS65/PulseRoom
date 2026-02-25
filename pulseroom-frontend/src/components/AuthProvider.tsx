'use client';

import { useEffect } from 'react';
import api from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';

export default function AuthProvider({ children }: { children: React.ReactNode }) {
  const { setUser, setAccessToken } = useAuthStore();

  useEffect(() => {
    let mounted = true;

    const initAuth = async () => {
      try {
        // Try to refresh token on initial load, which also provides the user object
        const res = await api.post('/auth/refresh');
        if (mounted && res.data?.user) {
          setUser(res.data.user);
          setAccessToken(res.data.accessToken);
        }
      } catch (err) {
        // Not logged in or expired, expected behavior
        if (mounted) {
          setUser(null);
          setAccessToken(null);
        }
      }
    };

    initAuth();

    return () => {
      mounted = false;
    };
  }, [setUser, setAccessToken]);

  return <>{children}</>;
}
