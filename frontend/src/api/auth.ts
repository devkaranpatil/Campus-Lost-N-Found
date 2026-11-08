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

export interface AlertPreference {
  type: string;
  emailAvailable: boolean;
  email: boolean;
  push: boolean;
}

export const updateProfileRequest = async (name: string): Promise<User> => {
  const { data } = await api.patch<{ user: User }>('/auth/me', { name });
  return data.user;
};

/** Changes the password; this device gets fresh tokens, other devices are signed out. */
export const changePasswordRequest = async (payload: {
  currentPassword: string;
  password: string;
  confirmPassword: string;
}): Promise<User> => {
  const { data } = await api.post<AuthResponse>('/auth/change-password', payload);
  return applyTokens(data);
};

export const getAlertPreferencesRequest = async (): Promise<AlertPreference[]> => {
  const { data } = await api.get<{ preferences: AlertPreference[] }>('/auth/me/preferences');
  return data.preferences;
};

export const updateAlertPreferencesRequest = async (
  changes: { email?: Record<string, boolean>; push?: Record<string, boolean> }
): Promise<AlertPreference[]> => {
  const { data } = await api.patch<{ preferences: AlertPreference[] }>('/auth/me/preferences', changes);
  return data.preferences;
};

/** Downloads everything stored about the account as a JSON file. */
export const downloadMyDataRequest = async (): Promise<void> => {
  const { data } = await api.get('/auth/me/export', { responseType: 'blob' });
  const url = URL.createObjectURL(data as Blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'campusfind-my-data.json';
  link.click();
  URL.revokeObjectURL(url);
};

export const deleteAccountRequest = async (password: string): Promise<void> => {
  await api.delete('/auth/me', { data: { password } });
  clearTokens();
};
