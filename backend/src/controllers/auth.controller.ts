import { Request, Response } from "express";
import asyncHandler from "express-async-handler";
import User from "../models/User.model";
import { AppError } from "../utils/AppError";
import { generateToken } from "../utils/generateToken";
import { authCookieOptions } from "../utils/cookieOptions";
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
  id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
});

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

  const token = generateToken({ id: user.id, role: user.role });
  res.cookie("token", token, authCookieOptions);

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

  const token = generateToken({ id: user.id, role: user.role });
  res.cookie("token", token, authCookieOptions);

  res.status(200).json({ user: toPublicUser(user) });
});

// @route  POST /api/auth/logout
// @access Private
export const logout = asyncHandler(async (_req: Request, res: Response) => {
  res.clearCookie("token", {
    httpOnly: authCookieOptions.httpOnly,
    secure: authCookieOptions.secure,
    sameSite: authCookieOptions.sameSite,
  });
  res.status(200).json({ message: "Logged out successfully" });
});

// @route  GET /api/auth/me
// @access Private
export const getMe = asyncHandler(async (req: Request, res: Response) => {
  // req.user is guaranteed to exist here because this route is behind `protect`
  res.status(200).json({ user: toPublicUser(req.user!) });
});
