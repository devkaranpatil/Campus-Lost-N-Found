import { Request, Response, NextFunction } from "express";
import asyncHandler from "express-async-handler";
import User, { UserRole } from "../models/User.model";
import { AppError } from "../utils/AppError";
import { JwtPayload, verifyAccessToken } from "../utils/generateToken";
import { ACCESS_TOKEN_COOKIE } from "../utils/cookieOptions";

/**
 * Verifies the access token from the HTTP-only cookie and attaches the
 * corresponding user (minus password) to req.user. Blocks the
 * request with 401 if the token is missing, invalid, expired, or
 * the user no longer exists.
 */
export const protect = asyncHandler(
  async (req: Request, _res: Response, next: NextFunction) => {
    const token = req.cookies?.[ACCESS_TOKEN_COOKIE];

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
