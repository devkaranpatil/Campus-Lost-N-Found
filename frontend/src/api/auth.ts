/**
 * Provides frontend API wrappers and auth request handling for the client.
 *
 * File: frontend/src/api/auth.ts
 */

import api from './axios';
import { clearTokens, setAccessToken, setStoredRefreshToken } from './tokenStore';
import type { User } from '../types/user';

interface AuthResponse {
  user: User;
  accessToken: string;
  refreshToken: string;
}

const applyTokens = (data: AuthResponse): User => {
  setAccessToken(data.accessToken);
  setStoredRefreshToken(data.refreshToken);
  return data.user;
};

export const registerRequest = async (payload: {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
}): Promise<User> => {
  const { data } = await api.post<AuthResponse>('/auth/register', payload);
  return applyTokens(data);
};

export const loginRequest = async (payload: {
  email: string;
  password: string;
  guardLogin?: boolean;
}): Promise<User> => {
  const { data } = await api.post<AuthResponse>('/auth/login', payload);
  return applyTokens(data);
};

export const logoutRequest = async (): Promise<void> => {
  try {
    await api.post('/auth/logout');
  } finally {
    // Always clear locally, even if the (stateless) server call fails -
    // the client discarding its tokens is what actually "logs out".
    clearTokens();
  }
};

export const getMeRequest = async (): Promise<User> => {
  const { data } = await api.get<{ user: User }>('/auth/me');
  return data.user;
};
