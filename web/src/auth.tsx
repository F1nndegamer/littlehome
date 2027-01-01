import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from './api';

export interface AuthUser {
  username: string;
  displayName: string;
}

interface AuthState {
  loading: boolean;
  authenticated: boolean;
  needsSetup: boolean;
  user: AuthUser | null;
  refresh: () => Promise<void>;
  setup: (username: string, password: string, displayName?: string) => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthCtx = createContext<AuthState | null>(null);

export function useAuth(): AuthState {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await api<{ authenticated: boolean; needsSetup: boolean; user?: AuthUser }>('/api/auth/me');
      setAuthenticated(!!res.authenticated);
      setNeedsSetup(!!res.needsSetup);
      setUser(res.user ?? null);
    } catch {
      setAuthenticated(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const onUnauthorized = () => setAuthenticated(false);
    window.addEventListener('lh:unauthorized', onUnauthorized);
    return () => window.removeEventListener('lh:unauthorized', onUnauthorized);
  }, [refresh]);

  const setup = useCallback(async (username: string, password: string, displayName?: string) => {
    const res = await api<{ user: AuthUser }>('/api/auth/setup', { body: { username, password, displayName } });
    setUser(res.user);
    setAuthenticated(true);
    setNeedsSetup(false);
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const res = await api<{ user: AuthUser }>('/api/auth/login', { body: { username, password } });
    setUser(res.user);
    setAuthenticated(true);
    setNeedsSetup(false);
  }, []);

  const logout = useCallback(async () => {
    try { await api('/api/auth/logout', { body: {} }); } catch { /* ignore */ }
    setUser(null);
    setAuthenticated(false);
  }, []);

  const value = useMemo(
    () => ({ loading, authenticated, needsSetup, user, refresh, setup, login, logout }),
    [loading, authenticated, needsSetup, user, refresh, setup, login, logout],
  );
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
