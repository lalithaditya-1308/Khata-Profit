import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { Role } from '../types';
import { loadJson, saveJson } from './format';

export interface Session {
  role: Role;
  name: string;
}

const KEY = 'kp_session';

interface AuthValue {
  session: Session | null;
  signIn: (role: Role) => void;
  signOut: () => void;
}

const AuthContext = createContext<AuthValue>({ session: null, signIn: () => {}, signOut: () => {} });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(() => loadJson<Session | null>(KEY, null));

  const value = useMemo<AuthValue>(
    () => ({
      session,
      signIn: (role) => {
        const next: Session = { role, name: role === 'shopkeeper' ? 'Ramesh Kumar' : 'Priya Sharma' };
        saveJson(KEY, next);
        setSession(next);
      },
      signOut: () => {
        try {
          localStorage.removeItem(KEY);
        } catch {
          // ignore
        }
        setSession(null);
      },
    }),
    [session],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  return useContext(AuthContext);
}
