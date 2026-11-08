import { createHash, randomBytes } from 'crypto';
import type { Types } from 'mongoose';
import AuthToken, { type AuthTokenPurpose } from '../models/AuthToken.model';

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export const VERIFY_EMAIL_TTL_MS = 24 * 60 * 60 * 1000;
export const RESET_PASSWORD_TTL_MS = 60 * 60 * 1000;

/** Issues a new single-use token, replacing any earlier one with the same purpose. */
export const issueAuthToken = async (
  userId: Types.ObjectId | string,
  purpose: AuthTokenPurpose,
  ttlMs: number
): Promise<string> => {
  const token = randomBytes(32).toString('hex');
  await AuthToken.deleteMany({ user: userId, purpose });
  await AuthToken.create({
    user: userId,
    purpose,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + ttlMs),
  });
  return token;
};

/** Consumes a token; returns its user id, or null if unknown, used or expired. */
export const consumeAuthToken = async (
  token: string,
  purpose: AuthTokenPurpose
): Promise<string | null> => {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const record = await AuthToken.findOneAndDelete({
    tokenHash: hashToken(token),
    purpose,
    expiresAt: { $gt: new Date() },
  });
  return record ? String(record.user) : null;
};
