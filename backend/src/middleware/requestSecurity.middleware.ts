/**
 * Provides Express middleware for request security, auth, file uploads, and error handling.
 *
 * File: backend/src/middleware/requestSecurity.middleware.ts
 */

import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/AppError';

const unsafeMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const attempts = new Map<string, { count: number; resetAt: number }>();

/** Reject browser state-changing requests from an untrusted Origin. */
export const enforceOrigin = (req: Request, _res: Response, next: NextFunction) => {
  const origin = req.get('origin');
  if (origin && unsafeMethods.has(req.method)) {
    const allowed = (process.env.FRONTEND_URL || 'http://localhost:5173')
      .split(',')
      .map((value) => value.trim());
    if (!allowed.includes(origin)) {
      throw new AppError(403, 'Request origin is not allowed');
    }
  }
  next();
};

/** Small dependency-free limiter for authentication and other abuse-prone APIs. */
export const rateLimit = (windowMs: number, max: number) => {
  return (req: Request, _res: Response, next: NextFunction) => {
    const now = Date.now();
    if (attempts.size > 10000) {
      for (const [entryKey, entry] of attempts) {
        if (entry.resetAt <= now) attempts.delete(entryKey);
      }
    }
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const current = attempts.get(key);

    if (!current || current.resetAt <= now) {
      attempts.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    current.count += 1;
    if (current.count > max) {
      throw new AppError(429, 'Too many requests. Please try again later.');
    }
    next();
  };
};
