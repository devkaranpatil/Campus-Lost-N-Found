import { Request, Response, NextFunction } from "express";
import asyncHandler from "express-async-handler";
import User, { IUser, UserRole, isEmailVerified } from "../models/User.model";
import { AppError } from "../utils/AppError";
import {
  JwtPayload,
  tokenMatchesUser,
  verifyAccessToken,
} from "../utils/generateToken";

const BEARER_PREFIX = "Bearer ";

const readBearerToken = (req: Request) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith(BEARER_PREFIX)) return "";
  return authHeader.slice(BEARER_PREFIX.length).trim();
};

/** Returns the user for a valid, unrevoked access token, or null. */
const resolveUser = async (token: string): Promise<IUser | null> => {
  let decoded: JwtPayload;
  try {
    decoded = verifyAccessToken(token);
  } catch {
    return null;
  }

  const user = await User.findById(decoded.id);
  if (!user || !tokenMatchesUser(decoded, user)) return null;
  return user;
};

/**
 * Verifies the access token from the `Authorization: Bearer <token>`
 * header and attaches the corresponding user (minus password) to
 * req.user. Blocks the request with 401 if the header is missing,
 * malformed, the token is invalid/expired/revoked, or the user no longer exists.
 */
export const protect = asyncHandler(
  async (req: Request, _res: Response, next: NextFunction) => {
    const token = readBearerToken(req);
    if (!token) {
      throw new AppError(401, "Not authorized, no access token provided");
    }

    const user = await resolveUser(token);
    if (!user) {
      throw new AppError(
        401,
        "Not authorized, invalid or expired access token",
      );
    }
    if (user.suspendedAt) {
      throw new AppError(403, "This account has been suspended. Contact campus security.");
    }

    req.user = user;
    next();
  },
);

/**
 * Like `protect`, but never blocks: public routes use it to tailor the
 * response (e.g. show private fields to the report owner). A missing or
 * bad token simply leaves req.user unset.
 */
export const optionalAuth = asyncHandler(
  async (req: Request, _res: Response, next: NextFunction) => {
    const token = readBearerToken(req);
    if (token) {
      const user = await resolveUser(token);
      if (user && !user.suspendedAt) req.user = user;
    }
    next();
  },
);

/**
 * Blocks unverified accounts from posting (reports, claims, messages).
 * Must run after `protect`. Legacy accounts count as verified.
 */
export const requireVerifiedEmail = (req: Request, _res: Response, next: NextFunction) => {
  if (!req.user) {
    throw new AppError(401, "Not authorized");
  }
  if (!isEmailVerified(req.user)) {
    throw new AppError(403, "Please verify your email address first - check your inbox for the link");
  }
  next();
};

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
