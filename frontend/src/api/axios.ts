/**
 * Provides frontend API wrappers and auth request handling for the client.
 *
 * File: frontend/src/api/axios.ts
 */

import axios, {
  AxiosError,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from "axios";
import {
  clearTokens,
  getAccessToken,
  getStoredRefreshToken,
  notifySessionExpired,
  setAccessToken,
  setStoredRefreshToken,
} from "./tokenStore";
import type { User } from "../types/user";

export interface AuthRequestConfig extends AxiosRequestConfig {
  skipAuthRefresh?: boolean;
}

interface RetriableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
  skipAuthRefresh?: boolean;
}

const baseURL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api";

/**
 * Shared Axios instance. All API calls should go through this so that
 * baseURL and auth-header handling stay consistent app-wide.
 *
 * Auth is header-based (Authorization: Bearer <token>) rather than
 * cookies - see the comment in backend/src/controllers/auth.controller.ts
 * for why. The access token is attached per-request by the interceptor
 * below; nothing here needs `withCredentials`.
 */
const api = axios.create({ baseURL });

// A separate, un-intercepted instance for the refresh call itself, so a
// failed refresh doesn't try to refresh-and-retry itself into a loop.
const refreshClient = axios.create({ baseURL });

interface RefreshResponse {
  user: User;
  accessToken: string;
  refreshToken: string;
}

let refreshPromise: Promise<RefreshResponse | null> | null = null;

/**
 * Exchanges the stored refresh token for a new access + refresh token
 * pair. Concurrent callers (e.g. several requests 401-ing at once)
 * share one in-flight refresh instead of each firing their own.
 */
const performRefresh = (): Promise<RefreshResponse | null> => {
  if (refreshPromise) return refreshPromise;

  const storedRefreshToken = getStoredRefreshToken();
  if (!storedRefreshToken) {
    return Promise.resolve(null);
  }

  refreshPromise = refreshClient
    .post<RefreshResponse>("/auth/refresh", {
      refreshToken: storedRefreshToken,
    })
    .then(({ data }) => {
      setAccessToken(data.accessToken);
      setStoredRefreshToken(data.refreshToken);
      return data;
    })
    .catch(() => {
      clearTokens();
      notifySessionExpired();
      return null;
    })
    .finally(() => {
      refreshPromise = null;
    });

  return refreshPromise;
};

/**
 * Call once on app load. If a refresh token is stored from a previous
 * session, exchanges it for a fresh access token and returns the user.
 * Returns null immediately (no network call) if nothing is stored.
 */
export const bootstrapSession = async (): Promise<User | null> => {
  const result = await performRefresh();
  return result?.user ?? null;
};

api.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token) {
    config.headers.set('Authorization', `Bearer ${token}`);
  }
  return config;
});

const skipRefreshFor = (url?: string) => {
  return (
    !url ||
    url.includes("/auth/login") ||
    url.includes("/auth/register") ||
    url.includes("/auth/refresh") ||
    url.includes("/auth/logout")
  );
};

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as RetriableRequestConfig | undefined;

    if (
      error.response?.status !== 401 ||
      !originalRequest ||
      originalRequest._retry ||
      originalRequest.skipAuthRefresh ||
      skipRefreshFor(originalRequest.url)
    ) {
      return Promise.reject(error);
    }

    originalRequest._retry = true;

    const refreshed = await performRefresh();
    if (!refreshed) {
      return Promise.reject(error);
    }

    return api(originalRequest);
  },
);

export default api;
