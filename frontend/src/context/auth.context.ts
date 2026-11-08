import { createContext } from 'react';
import type { User } from '../types/user';

export interface AuthContextValue {
  user: User | null;
  /** true only during the initial "am I already logged in" check on load */
  loading: boolean;
  login: (email: string, password: string, guardLogin?: boolean) => Promise<User>;
  /** Creates the account; the user confirms by email before the first sign-in. */
  register: (
    name: string,
    email: string,
    password: string,
    confirmPassword: string
  ) => Promise<void>;
  logout: () => Promise<void>;
  /** Re-reads the signed-in user (e.g. after verifying the email). */
  refreshUser: () => Promise<void>;
  setUser: (user: User | null) => void;
}

export const AuthContext = createContext<AuthContextValue | undefined>(
  undefined
);
