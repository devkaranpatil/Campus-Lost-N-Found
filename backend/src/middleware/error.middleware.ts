/**
 * Provides Express middleware for request security, auth, file uploads, and error handling.
 *
 * File: backend/src/middleware/error.middleware.ts
 */

import { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { AppError } from '../utils/AppError';

export const notFound = (req: Request, res: Response) => {
  res.status(404).json({ message: `Route not found: ${req.originalUrl}` });
};

/**
 * Central error handler. Must be registered last, after all routes.
 * - Known AppErrors: send their statusCode + message as-is.
 * - Multer errors (bad upload - too large, too many files, etc.): 400
 *   with Multer's own message instead of a generic 500.
 * - Mongoose duplicate key errors: surface a friendly 409.
 * - Mongoose validation errors: collect field messages into a 400.
 * - Anything else: log it, but never leak internals to the client.
 */
export const errorHandler = (
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
) => {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({ message: err.message });
  }

  if (err instanceof multer.MulterError) {
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'Image is too large - max size is 5MB'
        : err.message;
    return res.status(400).json({ message });
  }

  const databaseError = err as {
    code?: number;
    keyValue?: Record<string, unknown>;
  };

  // Mongoose duplicate key (e.g. email already registered)
  if (databaseError.code === 11000) {
    const field = Object.keys(databaseError.keyValue || {})[0] || 'field';
    return res.status(409).json({ message: `${field} is already in use` });
  }

  // Mongoose schema validation errors
  if (err instanceof Error && err.name === 'ValidationError') {
    return res.status(400).json({ message: err.message });
  }

  console.error(err);
  return res.status(500).json({ message: 'Internal server error' });
};
