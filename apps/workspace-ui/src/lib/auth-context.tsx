'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { clearToken, decodeToken, getToken, setToken } from './auth-storage';
import type { AuthenticatedUser } from './types';

interface AuthContextValue {
  user: AuthenticatedUser | null;
  token: string | null;
  ready: boolean;
  login: (accessToken: string) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function userFromToken(token: string): AuthenticatedUser | null {
  const payload = decodeToken(token);
  if (!payload) return null;
  return {
    userId: payload['sub'] as string,
    agencyId: payload['agencyId'] as string,
    email: payload['email'] as string,
    roles: (payload['roles'] as string[]) ?? [],
    permissions: (payload['permissions'] as string[]) ?? [],
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setTokenState] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setTokenState(getToken());
    setReady(true);
  }, []);

  const login = (accessToken: string) => {
    setToken(accessToken);
    setTokenState(accessToken);
  };

  const logout = () => {
    clearToken();
    setTokenState(null);
  };

  const user = token ? userFromToken(token) : null;

  return (
    <AuthContext.Provider value={{ user, token, ready, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

/** Redirects to the login page once we know there's no session - callers
 * render nothing meaningful until `ready` flips true to avoid a login-page flash. */
export function useRequireAuth(): AuthContextValue {
  const auth = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (auth.ready && !auth.token) {
      router.replace('/');
    }
  }, [auth.ready, auth.token, router]);

  return auth;
}
