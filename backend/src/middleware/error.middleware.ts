import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/AppError';

export const notFound = (req: Request, res: Response) => {
  res.status(404).json({ message: `Route not found: ${req.originalUrl}` });
};

/**
 * Central error handler. Must be registered last, after all routes.
 * - Known AppErrors: send their statusCode + message as-is.
 * - Mongoose duplicate key errors: surface a friendly 409.
 * - Mongoose validation errors: collect field messages into a 400.
 * - Anything else: log it, but never leak internals to the client.
 */
export const errorHandler = (
  err: Error & { code?: number; keyValue?: Record<string, unknown> },
  _req: Request,
  res: Response,
  _next: NextFunction
) => {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({ message: err.message });
  }

  // Mongoose duplicate key (e.g. email already registered)
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || 'field';
    return res.status(409).json({ message: `${field} is already in use` });
  }

  // Mongoose schema validation errors
  if (err.name === 'ValidationError') {
    return res.status(400).json({ message: err.message });
  }

  console.error(err.stack);
  return res.status(500).json({ message: 'Internal server error' });
};
