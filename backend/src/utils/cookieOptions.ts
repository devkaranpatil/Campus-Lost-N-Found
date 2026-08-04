import { CookieOptions } from 'express';

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Shared options for the HTTP-only auth cookies.
 * - httpOnly: JS on the page can never read the token (mitigates XSS).
 * - secure: only sent over HTTPS in production.
 * - sameSite: 'lax' works for same-site and top-level navigation;
 *   good enough since frontend and backend are different ports/hosts
 *   but not doing cross-site form posts.
 */
const baseAuthCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
};

export const accessTokenCookieOptions: CookieOptions = {
  ...baseAuthCookieOptions,
  maxAge: FIFTEEN_MINUTES_MS,
};

export const refreshTokenCookieOptions: CookieOptions = {
  ...baseAuthCookieOptions,
  maxAge: SEVEN_DAYS_MS,
};

export const clearAuthCookieOptions: CookieOptions = baseAuthCookieOptions;
