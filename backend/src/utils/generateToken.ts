/**
 * Shared backend utility helpers used across the application.
 *
 * File: backend/src/utils/generateToken.ts
 */

import jwt, { SignOptions } from 'jsonwebtoken';
import type { UserRole } from '../models/User.model';

export interface JwtPayload {
  id: string;
  role: UserRole;
}

const getJwtSecret = (
  envName: 'JWT_ACCESS_SECRET' | 'JWT_REFRESH_SECRET'
): string => {
  const secret = process.env[envName];

  if (secret) {
    return secret;
  }

  throw new Error(`${envName} is not defined in environment variables`);
};

/**
 * Signs a JWT containing the user's id and role.
 * Keeping the payload minimal (no email/name) reduces what leaks
 * if a token is ever decoded outside the app.
 */
const generateToken = (
  payload: JwtPayload,
  secret: string,
  expiresIn: SignOptions['expiresIn']
): string => {
  return jwt.sign(payload, secret, { expiresIn });
};

export const generateAccessToken = (payload: JwtPayload): string => {
  const expiresIn = (process.env.JWT_ACCESS_EXPIRES_IN ||
    '15m') as SignOptions['expiresIn'];

  return generateToken(payload, getJwtSecret('JWT_ACCESS_SECRET'), expiresIn);
};

export const generateRefreshToken = (payload: JwtPayload): string => {
  const expiresIn = (process.env.JWT_REFRESH_EXPIRES_IN ||
    '7d') as SignOptions['expiresIn'];

  return generateToken(payload, getJwtSecret('JWT_REFRESH_SECRET'), expiresIn);
};

export const verifyAccessToken = (token: string): JwtPayload => {
  return jwt.verify(token, getJwtSecret('JWT_ACCESS_SECRET')) as JwtPayload;
};

export const verifyRefreshToken = (token: string): JwtPayload => {
  return jwt.verify(token, getJwtSecret('JWT_REFRESH_SECRET')) as JwtPayload;
};
