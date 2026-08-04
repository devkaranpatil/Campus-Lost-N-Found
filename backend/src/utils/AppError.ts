/**
 * Represents a known, "operational" error we deliberately throw
 * (bad input, not found, unauthorized, etc.) as opposed to a bug.
 * The error middleware uses `isOperational` to decide whether to
 * expose the message to the client or hide it behind a generic one.
 */
export class AppError extends Error {
  public statusCode: number;
  public isOperational: boolean;

  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}
