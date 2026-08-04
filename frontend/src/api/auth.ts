import api from './axios';
import type { User } from '../types/user';

interface AuthResponse {
  user: User;
}

interface SessionResponse {
  user: User | null;
}

export const registerRequest = async (payload: {
  name: string;
  email: string;
  password: string;
}): Promise<User> => {
  const { data } = await api.post<AuthResponse>('/auth/register', payload);
  return data.user;
};

export const loginRequest = async (payload: {
  email: string;
  password: string;
}): Promise<User> => {
  const { data } = await api.post<AuthResponse>('/auth/login', payload);
  return data.user;
};

export const logoutRequest = async (): Promise<void> => {
  await api.post('/auth/logout');
};

export const refreshRequest = async (): Promise<User> => {
  const { data } = await api.post<AuthResponse>('/auth/refresh');
  return data.user;
};

export const getSessionRequest = async (): Promise<User | null> => {
  const { data } = await api.get<SessionResponse>('/auth/session');
  return data.user;
};

export const getMeRequest = async (): Promise<User> => {
  const { data } = await api.get<AuthResponse>('/auth/me');
  return data.user;
};
