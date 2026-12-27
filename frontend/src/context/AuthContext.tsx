import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { User } from '../types/user';
import { supabase } from '../api/supabase';
import { loadCampusUser, loginRequest, logoutRequest, registerRequest } from '../api/auth';
import { forgetPhotoUrls } from '../api/desk';
import { AuthContext } from './auth.context';

/**
 * Supabase Auth keeps the session (and refreshes it). This provider turns the
 * session into the campus user: their profile, role and suspension state.
 */
export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    setUser(await loadCampusUser());
  }, []);

  useEffect(() => {
    let active = true;
    loadCampusUser()
      .then((loaded) => active && setUser(loaded))
      .catch(() => active && setUser(null))
      .finally(() => active && setLoading(false));

    // Sign-out anywhere (or an expired session) clears the user here.
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        forgetPhotoUrls();
        setUser(null);
      }
      if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
        // Defer: calling Supabase inside this callback can deadlock the client.
        setTimeout(() => {
          loadCampusUser().then((loaded) => active && setUser(loaded)).catch(() => undefined);
        }, 0);
      }
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const login = async (email: string, password: string) => {
    const loggedInUser = await loginRequest({ email, password });
    setUser(loggedInUser);
    return loggedInUser;
  };

  const register = async (name: string, email: string, password: string, confirmPassword: string) => {
    await registerRequest({ name, email, password, confirmPassword });
  };

  const logout = async () => {
    await logoutRequest();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshUser, setUser }}>
      {children}
    </AuthContext.Provider>
  );
};
