/**
 * Implements route handlers for auth operations.
 *
 * File: backend/src/controllers/auth.controller.ts
 */

import { Request, Response } from "express";
import asyncHandler from "express-async-handler";
import User from "../models/User.model";
import { AppError } from "../utils/AppError";
import {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
} from "../utils/generateToken";
import {
  validateLoginInput,
  validateRegisterInput,
} from "../validators/auth.validator";

const toPublicUser = (user: {
  _id: unknown;
  name: string;
  email: string;
  role: string;
}) => ({
  id: String(user._id),
  name: user.name,
  email: user.email,
  role: user.role,
});

/**
 * Tokens are handed back in the JSON body rather than set as cookies.
 *
 * Why: httpOnly cookies need SameSite=None + Secure to survive a
 * cross-origin request, and Secure requires HTTPS. That's fine for a
 * same-domain production deploy, but breaks the common hackathon setup
 * of two laptops on a LAN talking over plain HTTP (SameSite=Lax cookies
 * are silently dropped on cross-origin requests, and browsers reject
 * SameSite=None cookies that aren't Secure). Header-based tokens have
 * no origin restrictions, so this works over plain HTTP anywhere.
 *
 * Trade-off: the access token is readable by frontend JS (kept in memory,
 * not localStorage) and the refresh token lives in localStorage, so this
 * is more exposed to XSS than httpOnly cookies would be. Fine for a
 * hackathon demo; for a real production deploy behind a single domain,
 * switching back to httpOnly cookies (with SameSite=Lax/Strict, same-site
 * by construction) would be the more defensive option.
 */
const issueTokens = (user: { id: string; role: string }) => {
  const payload = { id: user.id, role: user.role as "USER" | "ADMIN" };
  return {
    accessToken: generateAccessToken(payload),
    refreshToken: generateRefreshToken(payload),
  };
};

// @route  POST /api/auth/register
// @access Public
export const register = asyncHandler(async (req: Request, res: Response) => {
  const { valid, errors } = validateRegisterInput(req.body);
  if (!valid) {
    throw new AppError(400, errors.join(", "));
  }

  const { name, email, password } = req.body;

  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) {
    throw new AppError(409, "An account with this email already exists");
  }

  const user = await User.create({ name, email, password });
  const publicUser = toPublicUser(user);

  res.status(201).json({ user: publicUser, ...issueTokens(publicUser) });
});

// @route  POST /api/auth/login
// @access Public
export const login = asyncHandler(async (req: Request, res: Response) => {
  const { valid, errors } = validateLoginInput(req.body);
  if (!valid) {
    throw new AppError(400, errors.join(", "));
  }

  const { email, password, guardLogin } = req.body;

  // password has `select: false` on the schema, so it must be explicitly requested
  const user = await User.findOne({ email: email.toLowerCase() }).select(
    "+password",
  );

  // Same error for "no user" and "wrong password" - don't reveal which one
  // it was, so an attacker can't use this endpoint to enumerate emails.
  if (!user || !(await user.comparePassword(password))) {
    throw new AppError(401, "Invalid email or password");
  }

  if (guardLogin && user.role !== 'ADMIN') {
    throw new AppError(403, 'This account is not authorised for guard access');
  }

  const publicUser = toPublicUser(user);
  res.status(200).json({ user: publicUser, ...issueTokens(publicUser) });
});

// @route  POST /api/auth/refresh
// @access Public, requires a valid refresh token in the request body
// body: { refreshToken: string }
export const refresh = asyncHandler(async (req: Request, res: Response) => {
  const token = typeof req.body.refreshToken === "string" ? req.body.refreshToken : "";

  if (!token) {
    throw new AppError(401, "Not authorized, no refresh token provided");
  }

  let decoded;
  try {
    decoded = verifyRefreshToken(token);
  } catch {
    throw new AppError(401, "Not authorized, invalid or expired refresh token");
  }

  const user = await User.findById(decoded.id);
  if (!user) {
    throw new AppError(401, "Not authorized, user no longer exists");
  }

  const publicUser = toPublicUser(user);
  // Rotate both tokens on every refresh.
  res.status(200).json({ user: publicUser, ...issueTokens(publicUser) });
});

// @route  POST /api/auth/logout
// @access Public
export const logout = asyncHandler(async (_req: Request, res: Response) => {
  // Tokens are stateless (no server-side session/blacklist), so logging
  // out is really just the client discarding its stored tokens. This
  // endpoint exists for symmetry and as a hook if a token blacklist is
  // added later.
  res.status(200).json({ message: "Logged out successfully" });
});

// @route  GET /api/auth/me
// @access Private
export const getMe = asyncHandler(async (req: Request, res: Response) => {
  // req.user is guaranteed to exist here because this route is behind `protect`
  res.status(200).json({ user: toPublicUser(req.user!) });
});
