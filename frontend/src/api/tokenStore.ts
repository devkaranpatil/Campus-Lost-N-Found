/**
 * Provides frontend API wrappers and auth request handling for the client.
 *
 * File: frontend/src/api/tokenStore.ts
 */

const REFRESH_TOKEN_KEY = 'clf_refresh_token';

// The access token lives only in memory (lost on a hard page reload,
// which is fine - axios.ts re-derives it from the refresh token on
// startup). Keeping it out of localStorage limits what an XSS payload
// could exfiltrate to just the longer-lived refresh token.
let accessToken: string | null = null;

export const getAccessToken = () => accessToken;

export const setAccessToken = (token: string | null) => {
  accessToken = token;
};

export const getStoredRefreshToken = () =>
  localStorage.getItem(REFRESH_TOKEN_KEY);

export const setStoredRefreshToken = (token: string | null) => {
  if (token) {
    localStorage.setItem(REFRESH_TOKEN_KEY, token);
  } else {
    localStorage.removeItem(REFRESH_TOKEN_KEY);
  }
};

export const clearTokens = () => {
  setAccessToken(null);
  setStoredRefreshToken(null);
};

/**
 * Fired when a request fails auth and can't be recovered (no/invalid
 * refresh token). AuthContext subscribes to this so the UI reflects
 * being logged out immediately, instead of only on the next manual
 * session check.
 */
type SessionExpiredListener = () => void;
const sessionExpiredListeners = new Set<SessionExpiredListener>();

export const onSessionExpired = (listener: SessionExpiredListener) => {
  sessionExpiredListeners.add(listener);
  return () => {
    sessionExpiredListeners.delete(listener);
  };
};

export const notifySessionExpired = () => {
  sessionExpiredListeners.forEach((listener) => listener());
};
