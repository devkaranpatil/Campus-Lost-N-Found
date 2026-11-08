import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/AppError';
import { getAllowedOrigins } from '../config/env';

const unsafeMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Reject browser state-changing requests from an untrusted Origin. */
export const enforceOrigin = (req: Request, _res: Response, next: NextFunction) => {
  const origin = req.get('origin');
  if (origin && unsafeMethods.has(req.method)) {
    if (!getAllowedOrigins().includes(origin)) {
      throw new AppError(403, 'Request origin is not allowed');
    }
  }
  next();
};

/**
 * Small dependency-free, in-memory, per-IP limiter for abuse-prone APIs.
 * Each call creates its own counter table, so separate limits never share counts.
 */
export const rateLimit = (windowMs: number, max: number) => {
  const attempts = new Map<string, { count: number; resetAt: number }>();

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
