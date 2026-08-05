import { Request, Response } from "express";
import asyncHandler from "express-async-handler";
import User from "../models/User.model";
import { AppError } from "../utils/AppError";
import {
  generateAccessToken,
  generateRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
} from "../utils/generateToken";
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  accessTokenCookieOptions,
  clearAuthCookieOptions,
  refreshTokenCookieOptions,
} from "../utils/cookieOptions";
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

const setAuthCookies = (res: Response, user: { id: string; role: string }) => {
  const payload = { id: user.id, role: user.role as "USER" | "ADMIN" };

  res.cookie(
    ACCESS_TOKEN_COOKIE,
    generateAccessToken(payload),
    accessTokenCookieOptions,
  );
  res.cookie(
    REFRESH_TOKEN_COOKIE,
    generateRefreshToken(payload),
    refreshTokenCookieOptions,
  );
};

const clearAuthCookies = (res: Response) => {
  res.clearCookie(ACCESS_TOKEN_COOKIE, clearAuthCookieOptions);
  res.clearCookie(REFRESH_TOKEN_COOKIE, clearAuthCookieOptions);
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

  setAuthCookies(res, user);

  res.status(201).json({ user: toPublicUser(user) });
});

// @route  POST /api/auth/login
// @access Public
export const login = asyncHandler(async (req: Request, res: Response) => {
  const { valid, errors } = validateLoginInput(req.body);
  if (!valid) {
    throw new AppError(400, errors.join(", "));
  }

  const { email, password } = req.body;

  // password has `select: false` on the schema, so it must be explicitly requested
  const user = await User.findOne({ email: email.toLowerCase() }).select(
    "+password",
  );

  // Same error for "no user" and "wrong password" - don't reveal which one
  // it was, so an attacker can't use this endpoint to enumerate emails.
  if (!user || !(await user.comparePassword(password))) {
    throw new AppError(401, "Invalid email or password");
  }

  setAuthCookies(res, user);

  res.status(200).json({ user: toPublicUser(user) });
});

// @route  POST /api/auth/refresh
// @access Public, requires a valid refresh token cookie
export const refresh = asyncHandler(async (req: Request, res: Response) => {
  const token = req.cookies?.[REFRESH_TOKEN_COOKIE];

  if (!token) {
    throw new AppError(401, "Not authorized, no refresh token provided");
  }

  let decoded;
  try {
    decoded = verifyRefreshToken(token);
  } catch {
    clearAuthCookies(res);
    throw new AppError(401, "Not authorized, invalid or expired refresh token");
  }

  const user = await User.findById(decoded.id);
  if (!user) {
    clearAuthCookies(res);
    throw new AppError(401, "Not authorized, user no longer exists");
  }

  setAuthCookies(res, user);
  res.status(200).json({ user: toPublicUser(user) });
});

// @route  GET /api/auth/session
// @access Public
export const getSession = asyncHandler(async (req: Request, res: Response) => {
  const accessToken = req.cookies?.[ACCESS_TOKEN_COOKIE];

  if (accessToken) {
    try {
      const decoded = verifyAccessToken(accessToken);
      const user = await User.findById(decoded.id);

      if (user) {
        res.status(200).json({ user: toPublicUser(user) });
        return;
      }
    } catch {
      // Fall through to refresh token handling below.
    }
  }

  const refreshToken = req.cookies?.[REFRESH_TOKEN_COOKIE];

  if (!refreshToken) {
    res.status(200).json({ user: null });
    return;
  }

  try {
    const decoded = verifyRefreshToken(refreshToken);
    const user = await User.findById(decoded.id);

    if (!user) {
      clearAuthCookies(res);
      res.status(200).json({ user: null });
      return;
    }

    setAuthCookies(res, user);
    res.status(200).json({ user: toPublicUser(user) });
  } catch {
    clearAuthCookies(res);
    res.status(200).json({ user: null });
  }
});

// @route  POST /api/auth/logout
// @access Public
export const logout = asyncHandler(async (_req: Request, res: Response) => {
  clearAuthCookies(res);
  res.status(200).json({ message: "Logged out successfully" });
});

// @route  GET /api/auth/me
// @access Private
export const getMe = asyncHandler(async (req: Request, res: Response) => {
  // req.user is guaranteed to exist here because this route is behind `protect`
  res.status(200).json({ user: toPublicUser(req.user!) });
});
