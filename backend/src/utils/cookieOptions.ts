/**
 * Shared backend utility helpers used across the application.
 *
 * File: backend/src/utils/cookieOptions.ts
 */

import { CookieOptions } from "express";

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const isProduction = process.env.NODE_ENV === "production";
const useSecureCookies = process.env.COOKIE_SECURE === "true" || isProduction;
const sameSite =
  (process.env.COOKIE_SAME_SITE as CookieOptions["sameSite"]) ||
  (isProduction ? "none" : "lax");

export const ACCESS_TOKEN_COOKIE = "accessToken";
export const REFRESH_TOKEN_COOKIE = "refreshToken";

/**
 * Shared options for the HTTP-only auth cookies.
 * - httpOnly: prevents JavaScript from reading the token.
 * - secure: required for SameSite=None in production.
 * - sameSite: use None in production for cross-origin API auth.
 * - path: consistently set so cookies can be cleared reliably.
 */
const baseAuthCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: useSecureCookies,
  sameSite,
  path: "/",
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
