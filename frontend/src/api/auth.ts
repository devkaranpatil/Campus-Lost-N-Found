import api from './axios';
import type { User } from '../types/user';

interface AuthResponse {
  user: User;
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

export const getMeRequest = async (): Promise<User> => {
  const { data } = await api.get<AuthResponse>('/auth/me');
  return data.user;
};
