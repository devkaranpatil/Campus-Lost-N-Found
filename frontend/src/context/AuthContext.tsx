import {
  createContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { User } from '../types/user';
import {
  getSessionRequest,
  loginRequest,
  logoutRequest,
  registerRequest,
} from '../api/auth';

interface AuthContextValue {
  user: User | null;
  /** true only during the initial "am I already logged in" check on load */
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | undefined>(
  undefined
);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const checkedInitialSession = useRef(false);

  // On first load, check whether the auth cookie from a previous
  // session is still valid, so refreshing the page doesn't log you out.
  useEffect(() => {
    if (checkedInitialSession.current) {
      return;
    }

    checkedInitialSession.current = true;
    getSessionRequest()
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  const login = async (email: string, password: string) => {
    const loggedInUser = await loginRequest({ email, password });
    setUser(loggedInUser);
  };

  const register = async (name: string, email: string, password: string) => {
    const newUser = await registerRequest({ name, email, password });
    setUser(newUser);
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
