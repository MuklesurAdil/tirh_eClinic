'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api, clearAccessToken, saveAccessToken, tryRefresh } from './api';

export type RoleName = 'SUPER_ADMIN' | 'ADMIN' | 'DOCTOR' | 'STAFF' | 'PATIENT';

export type SessionUser = {
  id: string;
  name: string;
  role: RoleName;
  email: string | null;
  mobile: string | null;
  isActive: boolean;
  mustChangePassword: boolean;
  permissions: string[];
  clinicIds: string[];
  registrationNumber?: string | null;
  gender?: string | null;
  dateOfBirth?: string | null;
  ageYears?: number | null;
  address?: string | null;
  clinics?: { id: string; name: string }[];
  isClinicManager?: boolean;
  approvalStatus?: 'PENDING' | 'APPROVED' | 'REJECTED';
};

type SessionValue = {
  user: SessionUser | null;
  ready: boolean;
  setUser: (user: SessionUser | null) => void;
  establish: (accessToken: string) => Promise<SessionUser>;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const refreshed = await tryRefresh();
      if (!refreshed) {
        if (active) setReady(true);
        return;
      }
      try {
        const me = await api<SessionUser>('/users/me');
        if (active) setUser(me);
      } catch {
        clearAccessToken();
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const value = useMemo<SessionValue>(
    () => ({
      user,
      ready,
      setUser,
      async establish(accessToken: string) {
        saveAccessToken(accessToken);
        const me = await api<SessionUser>('/users/me');
        setUser(me);
        return me;
      },
      async signOut() {
        try {
          await api('/auth/logout', { method: 'POST' });
        } catch {
          // The local session is cleared even if the network call fails.
        }
        clearAccessToken();
        setUser(null);
      },
    }),
    [ready, user],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('Session is unavailable');
  return value;
}
