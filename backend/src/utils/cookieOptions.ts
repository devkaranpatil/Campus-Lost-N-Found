import { CookieOptions } from 'express';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Options for the HTTP-only auth cookie.
 * - httpOnly: JS on the page can never read the token (mitigates XSS).
 * - secure: only sent over HTTPS in production.
 * - sameSite: 'lax' works for same-site and top-level navigation;
 *   good enough since frontend and backend are different ports/hosts
 *   but not doing cross-site form posts.
 */
export const authCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  maxAge: SEVEN_DAYS_MS,
};
