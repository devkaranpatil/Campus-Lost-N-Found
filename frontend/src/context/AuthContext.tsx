/**
 * Defines React context providers and shared app state logic.
 *
 * File: frontend/src/context/AuthContext.tsx
 */

import {
  createContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { User } from '../types/user';
import { bootstrapSession } from '../api/axios';
import { onSessionExpired } from '../api/tokenStore';
import { loginRequest, logoutRequest, registerRequest } from '../api/auth';

interface AuthContextValue {
  user: User | null;
  /** true only during the initial "am I already logged in" check on load */
  loading: boolean;
  login: (email: string, password: string, guardLogin?: boolean) => Promise<User>;
  register: (
    name: string,
    email: string,
    password: string,
    confirmPassword: string
  ) => Promise<User>;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | undefined>(
  undefined
);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const checkedInitialSession = useRef(false);

  // On first load, exchange a stored refresh token (if any) for a fresh
  // access token, so refreshing the page doesn't log you out even though
  // the access token itself only lives in memory.
  useEffect(() => {
    if (checkedInitialSession.current) {
      return;
    }

    checkedInitialSession.current = true;
    bootstrapSession()
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  // If a request fails auth and the refresh token turns out to be
  // invalid/expired too, reflect that in the UI immediately rather than
  // leaving a stale "logged in" state around.
  useEffect(() => {
    return onSessionExpired(() => setUser(null));
  }, []);

  const login = async (email: string, password: string, guardLogin = false) => {
    const loggedInUser = await loginRequest({ email, password, guardLogin });
    setUser(loggedInUser);
    return loggedInUser;
  };

  const register = async (
    name: string,
    email: string,
    password: string,
    confirmPassword: string
  ) => {
    const newUser = await registerRequest({
      name,
      email,
      password,
      confirmPassword,
    });
    setUser(newUser);
    return newUser;
  };

  const logout = async () => {
    await logoutRequest();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
};
