/**
 * Provides Express middleware for request security, auth, file uploads, and error handling.
 *
 * File: backend/src/middleware/auth.middleware.ts
 */

import { Request, Response, NextFunction } from "express";
import asyncHandler from "express-async-handler";
import User, { UserRole } from "../models/User.model";
import { AppError } from "../utils/AppError";
import { JwtPayload, verifyAccessToken } from "../utils/generateToken";

const BEARER_PREFIX = "Bearer ";

/**
 * Verifies the access token from the `Authorization: Bearer <token>`
 * header and attaches the corresponding user (minus password) to
 * req.user. Blocks the request with 401 if the header is missing,
 * malformed, the token is invalid/expired, or the user no longer exists.
 */
export const protect = asyncHandler(
  async (req: Request, _res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith(BEARER_PREFIX)) {
      throw new AppError(401, "Not authorized, no access token provided");
    }

    const token = authHeader.slice(BEARER_PREFIX.length).trim();
    if (!token) {
      throw new AppError(401, "Not authorized, no access token provided");
    }

    let decoded: JwtPayload;
    try {
      decoded = verifyAccessToken(token);
    } catch {
      throw new AppError(
        401,
        "Not authorized, invalid or expired access token",
      );
    }

    const user = await User.findById(decoded.id);
    if (!user) {
      throw new AppError(401, "Not authorized, user no longer exists");
    }

    req.user = user;
    next();
  },
);

/**
 * Restricts a route to specific roles. Must run after `protect`.
 * Usage: router.delete('/:id', protect, authorize('ADMIN'), handler)
 */
export const authorize = (...roles: UserRole[]) => {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      throw new AppError(401, "Not authorized");
    }
    if (!roles.includes(req.user.role)) {
      throw new AppError(
        403,
        `Role '${req.user.role}' is not permitted to perform this action`,
      );
    }
    next();
  };
};
