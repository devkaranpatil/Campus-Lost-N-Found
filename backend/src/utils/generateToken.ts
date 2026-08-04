import jwt, { SignOptions } from 'jsonwebtoken';
import type { UserRole } from '../models/User.model';

export interface JwtPayload {
  id: string;
  role: UserRole;
}

/**
 * Signs a JWT containing the user's id and role.
 * Keeping the payload minimal (no email/name) reduces what leaks
 * if a token is ever decoded outside the app.
 */
export const generateToken = (payload: JwtPayload): string => {
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    throw new Error('JWT_SECRET is not defined in environment variables');
  }

  const expiresIn = (process.env.JWT_EXPIRES_IN ||
    '7d') as SignOptions['expiresIn'];

  return jwt.sign(payload, secret, { expiresIn });
};
