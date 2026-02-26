'use client';

import { useEffect, useRef } from 'react';
import api from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';

export default function AuthProvider({ children }: { children: React.ReactNode }) {
  const setUser = useAuthStore((s) => s.setUser);
  const setAccessToken = useAuthStore((s) => s.setAccessToken);
  // Ensure this runs exactly once per mount, not on every render
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;

    const initAuth = async () => {
      try {
        // Silently try to restore session from HttpOnly cookie
        const res = await api.post('/auth/refresh');
        if (res.data?.user) {
          setUser(res.data.user);
          setAccessToken(res.data.accessToken);
        }
      } catch {
        // No valid session — do NOT redirect here, just clear state
        setUser(null);
        setAccessToken(null);
      }
    };

    initAuth();
  }, []); // Empty deps — run once on mount only

  return <>{children}</>;
}
