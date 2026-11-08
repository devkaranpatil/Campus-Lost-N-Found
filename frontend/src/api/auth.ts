import api from './axios';
import {
  clearTokens,
  getStoredRefreshToken,
  setAccessToken,
  setStoredRefreshToken,
} from './tokenStore';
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
    // Sending the refresh token lets the server revoke this session's tokens.
    await api.post('/auth/logout', { refreshToken: getStoredRefreshToken() });
  } finally {
    // Always clear locally, even if the (stateless) server call fails -
    // the client discarding its tokens is what actually "logs out".
    clearTokens();
  }
};

export const verifyEmailRequest = async (token: string): Promise<User> => {
  const { data } = await api.post<{ user: User }>('/auth/verify-email', { token });
  return data.user;
};

export const resendVerificationRequest = async (): Promise<string> => {
  const { data } = await api.post<{ message: string }>('/auth/resend-verification');
  return data.message;
};

export const forgotPasswordRequest = async (email: string): Promise<string> => {
  const { data } = await api.post<{ message: string }>('/auth/forgot-password', { email });
  return data.message;
};

export const resetPasswordRequest = async (payload: {
  token: string;
  password: string;
  confirmPassword: string;
}): Promise<string> => {
  const { data } = await api.post<{ message: string }>('/auth/reset-password', payload);
  return data.message;
};

export const getMeRequest = async (): Promise<User> => {
  const { data } = await api.get<{ user: User }>('/auth/me');
  return data.user;
};
