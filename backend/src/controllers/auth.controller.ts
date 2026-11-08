import { Request, Response } from "express";
import asyncHandler from "express-async-handler";
import User, { type IUser, isEmailVerified } from "../models/User.model";
import { AppError } from "../utils/AppError";
import {
  generateAccessToken,
  generateRefreshToken,
  tokenMatchesUser,
  verifyRefreshToken,
} from "../utils/generateToken";
import {
  validateLoginInput,
  validateNewPassword,
  validateRegisterInput,
} from "../validators/auth.validator";
import {
  consumeAuthToken,
  issueAuthToken,
  RESET_PASSWORD_TTL_MS,
  VERIFY_EMAIL_TTL_MS,
} from "../services/authToken.service";
import { appUrl, sendEmail } from "../services/email.service";
import { deleteAccount, exportAccountData } from "../services/account.service";
import { describePrefs, readPrefsUpdate } from "../services/notificationPrefs";

const toPublicUser = (user: Pick<IUser, "_id" | "name" | "email" | "role" | "emailVerified">) => ({
  id: String(user._id),
  name: user.name,
  email: user.email,
  role: user.role,
  emailVerified: isEmailVerified(user),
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
const issueTokens = (user: Pick<IUser, "_id" | "role" | "tokenVersion">) => {
  const payload = {
    id: String(user._id),
    role: user.role,
    ver: user.tokenVersion ?? 0,
  };
  return {
    accessToken: generateAccessToken(payload),
    refreshToken: generateRefreshToken(payload),
  };
};

const sendVerificationEmail = async (user: Pick<IUser, "_id" | "name" | "email">) => {
  const token = await issueAuthToken(String(user._id), "VERIFY_EMAIL", VERIFY_EMAIL_TTL_MS);
  await sendEmail({
    to: user.email,
    subject: "Confirm your Campus Lost & Found email",
    text: `Hi ${user.name},\n\nConfirm your email address to start posting reports and claims:\n${appUrl(`/verify-email?token=${token}`)}\n\nThis link expires in 24 hours.\n\nCampus Lost & Found`,
  }).catch((error: unknown) => {
    console.error("Could not send verification email:", (error as Error).message);
  });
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

  const user = await User.create({ name, email, password, emailVerified: false });
  await sendVerificationEmail(user);

  res.status(201).json({ user: toPublicUser(user), ...issueTokens(user) });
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

  if (user.suspendedAt) {
    throw new AppError(403, `This account has been suspended${user.suspendedReason ? `: ${user.suspendedReason}` : ''}. Contact campus security.`);
  }

  if (guardLogin && user.role !== 'ADMIN') {
    throw new AppError(403, 'This account is not authorised for guard access');
  }

  res.status(200).json({ user: toPublicUser(user), ...issueTokens(user) });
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
  if (!tokenMatchesUser(decoded, user) || user.suspendedAt) {
    throw new AppError(401, "Not authorized, session has been signed out");
  }

  // Rotate both tokens on every refresh.
  res.status(200).json({ user: toPublicUser(user), ...issueTokens(user) });
});

// @route  POST /api/auth/logout
// @access Public
// body: { refreshToken?: string }
export const logout = asyncHandler(async (req: Request, res: Response) => {
  // Bumping tokenVersion revokes every access and refresh token issued to
  // this user (signs out all devices), so a copied token stops working as
  // soon as the owner logs out. A missing/invalid token is not an error:
  // the client clears its own tokens either way.
  const token = typeof req.body?.refreshToken === "string" ? req.body.refreshToken : "";
  if (token) {
    try {
      const decoded = verifyRefreshToken(token);
      await User.updateOne(
        { _id: decoded.id, tokenVersion: decoded.ver ?? 0 },
        { $inc: { tokenVersion: 1 } },
      );
    } catch {
      // Expired or forged token - nothing to revoke.
    }
  }

  res.status(200).json({ message: "Logged out successfully" });
});

// @route  GET /api/auth/me
// @access Private
export const getMe = asyncHandler(async (req: Request, res: Response) => {
  // req.user is guaranteed to exist here because this route is behind `protect`
  res.status(200).json({ user: toPublicUser(req.user!) });
});

// @route  POST /api/auth/verify-email
// @access Public - body: { token }
export const verifyEmail = asyncHandler(async (req: Request, res: Response) => {
  const token = typeof req.body.token === "string" ? req.body.token.trim() : "";
  const userId = await consumeAuthToken(token, "VERIFY_EMAIL");
  if (!userId) {
    throw new AppError(400, "This verification link is invalid or has expired");
  }

  const user = await User.findByIdAndUpdate(
    userId,
    { $set: { emailVerified: true } },
    { returnDocument: "after" },
  );
  if (!user) {
    throw new AppError(400, "This verification link is invalid or has expired");
  }

  res.status(200).json({ user: toPublicUser(user), message: "Email verified" });
});

// @route  POST /api/auth/resend-verification
// @access Private
export const resendVerification = asyncHandler(async (req: Request, res: Response) => {
  const user = req.user!;
  if (isEmailVerified(user)) {
    res.status(200).json({ message: "Your email is already verified" });
    return;
  }

  await sendVerificationEmail(user);
  res.status(200).json({ message: "Verification email sent" });
});

// @route  POST /api/auth/forgot-password
// @access Public - body: { email }
export const forgotPassword = asyncHandler(async (req: Request, res: Response) => {
  const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";

  // Always the same answer, so this can't be used to find registered emails.
  const reply = { message: "If an account exists for that email, a reset link is on its way" };
  if (!email) {
    res.status(200).json(reply);
    return;
  }

  const user = await User.findOne({ email });
  if (user) {
    const token = await issueAuthToken(String(user._id), "RESET_PASSWORD", RESET_PASSWORD_TTL_MS);
    await sendEmail({
      to: user.email,
      subject: "Reset your Campus Lost & Found password",
      text: `Hi ${user.name},\n\nSomeone asked to reset your password. If it was you, open this link within an hour:\n${appUrl(`/reset-password?token=${token}`)}\n\nIf it wasn't you, you can ignore this email.\n\nCampus Lost & Found`,
    }).catch((error: unknown) => {
      console.error("Could not send reset email:", (error as Error).message);
    });
  }

  res.status(200).json(reply);
});

// @route  POST /api/auth/reset-password
// @access Public - body: { token, password, confirmPassword }
export const resetPassword = asyncHandler(async (req: Request, res: Response) => {
  const errors = validateNewPassword(req.body.password, req.body.confirmPassword);
  if (errors.length > 0) {
    throw new AppError(400, errors.join(", "));
  }

  const token = typeof req.body.token === "string" ? req.body.token.trim() : "";
  const userId = await consumeAuthToken(token, "RESET_PASSWORD");
  const user = userId ? await User.findById(userId) : null;
  if (!user) {
    throw new AppError(400, "This reset link is invalid or has expired");
  }

  user.password = req.body.password;
  // The link proved the person controls the inbox.
  user.emailVerified = true;
  // Sign out every existing session - whoever knew the old password is out.
  user.tokenVersion = (user.tokenVersion ?? 0) + 1;
  await user.save();

  res.status(200).json({ message: "Password updated - please sign in with your new password" });
});

// @route  PATCH /api/auth/me   body: { name }
// @access Private
export const updateProfile = asyncHandler(async (req: Request, res: Response) => {
  const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
  if (name.length < 2 || name.length > 60) {
    throw new AppError(400, "Name must be between 2 and 60 characters");
  }
  const user = req.user!;
  user.name = name;
  await user.save();
  res.status(200).json({ user: toPublicUser(user) });
});

// @route  POST /api/auth/change-password   body: { currentPassword, password, confirmPassword }
// @access Private - signs out other devices, keeps this one signed in
export const changePassword = asyncHandler(async (req: Request, res: Response) => {
  const errors = validateNewPassword(req.body.password, req.body.confirmPassword);
  if (errors.length > 0) {
    throw new AppError(400, errors.join(", "));
  }
  const user = await User.findById(req.user!._id).select("+password");
  if (!user || typeof req.body.currentPassword !== "string" || !(await user.comparePassword(req.body.currentPassword))) {
    throw new AppError(400, "Your current password is incorrect");
  }

  user.password = req.body.password;
  user.tokenVersion = (user.tokenVersion ?? 0) + 1;
  await user.save();

  res.status(200).json({ user: toPublicUser(user), ...issueTokens(user), message: "Password changed" });
});

// @route  GET /api/auth/me/preferences
// @access Private
export const getAlertPreferences = asyncHandler(async (req: Request, res: Response) => {
  res.status(200).json({ preferences: describePrefs(req.user!) });
});

// @route  PATCH /api/auth/me/preferences   body: { email?: {TYPE: bool}, push?: {TYPE: bool} }
// @access Private
export const updateAlertPreferences = asyncHandler(async (req: Request, res: Response) => {
  const updates = readPrefsUpdate(req.body ?? {});
  const user = await User.findByIdAndUpdate(req.user!._id, { $set: updates }, { returnDocument: "after" });
  res.status(200).json({ preferences: describePrefs(user!) });
});

// @route  GET /api/auth/me/export
// @access Private - JSON download of everything stored about the account
export const exportMyData = asyncHandler(async (req: Request, res: Response) => {
  const data = await exportAccountData(req.user!);
  res.setHeader("Content-Disposition", 'attachment; filename="campusfind-my-data.json"');
  res.status(200).json(data);
});

// @route  DELETE /api/auth/me   body: { password }
// @access Private - permanent
export const deleteMyAccount = asyncHandler(async (req: Request, res: Response) => {
  const user = await User.findById(req.user!._id).select("+password");
  if (!user || typeof req.body?.password !== "string" || !(await user.comparePassword(req.body.password))) {
    throw new AppError(400, "Enter your password to confirm");
  }
  await deleteAccount(user);
  res.status(200).json({ message: "Your account and personal data were deleted" });
});
