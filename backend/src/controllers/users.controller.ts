import { Request, Response } from 'express';
import asyncHandler from 'express-async-handler';
import mongoose from 'mongoose';
import Claim from '../models/Claim.model';
import Item from '../models/Item.model';
import ModerationReport from '../models/ModerationReport.model';
import User, { isEmailVerified, type IUser, type UserRole } from '../models/User.model';
import { AppError } from '../utils/AppError';
import { recordAudit } from '../services/audit.service';

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const summarize = (user: IUser) => ({
  id: String(user._id),
  name: user.name,
  email: user.email,
  role: user.role,
  emailVerified: isEmailVerified(user),
  suspendedAt: user.suspendedAt,
  suspendedReason: user.suspendedReason,
  createdAt: user.createdAt,
});

const findUserOrThrow = async (id: string) => {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new AppError(400, 'Invalid user id');
  const user = await User.findById(id);
  if (!user) throw new AppError(404, 'User not found');
  return user;
};

// @route  GET /api/admin/users?search=&role=&status=suspended&page=1
// @access Admin
export const listUsers = asyncHandler(async (req: Request, res: Response) => {
  const filter: Record<string, unknown> = {};
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 80) : '';
  if (search) {
    const pattern = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: pattern }, { email: pattern }];
  }
  if (req.query.role === 'ADMIN' || req.query.role === 'USER') filter.role = req.query.role;
  if (req.query.status === 'suspended') filter.suspendedAt = { $exists: true };

  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = 25;
  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    User.countDocuments(filter),
  ]);

  const rows = await Promise.all(
    users.map(async (user) => {
      const [reports, claims, rejectedClaims] = await Promise.all([
        Item.countDocuments({ reporter: user._id }),
        Claim.countDocuments({ claimant: user._id }),
        Claim.countDocuments({ claimant: user._id, status: 'REJECTED' }),
      ]);
      return { ...summarize(user), reports, claims, rejectedClaims };
    })
  );

  res.status(200).json({ users: rows, page, total, totalPages: Math.max(Math.ceil(total / limit), 1) });
});

// @route  GET /api/admin/users/:id
// @access Admin - the student's history, to judge suspicious claims
export const getUserHistory = asyncHandler(async (req: Request, res: Response) => {
  const user = await findUserOrThrow(String(req.params.id));
  const [claims, reports, flagsFiled] = await Promise.all([
    Claim.find({ claimant: user._id }).populate('item', 'title type status').sort({ createdAt: -1 }).limit(100),
    Item.find({ reporter: user._id }).select('title type status createdAt').sort({ createdAt: -1 }).limit(100),
    ModerationReport.countDocuments({ reportedBy: user._id }),
  ]);
  res.status(200).json({ user: summarize(user), claims, reports, flagsFiled });
});

// @route  PATCH /api/admin/users/:id/role   body: { role: 'USER' | 'ADMIN' }
// @access Admin
export const setUserRole = asyncHandler(async (req: Request, res: Response) => {
  const user = await findUserOrThrow(String(req.params.id));
  const role = req.body.role as UserRole;
  if (role !== 'USER' && role !== 'ADMIN') {
    throw new AppError(400, "Role must be 'USER' or 'ADMIN'");
  }
  if (String(user._id) === String(req.user!._id)) {
    throw new AppError(400, "You can't change your own role");
  }
  if (user.role === role) {
    res.status(200).json({ user: summarize(user) });
    return;
  }
  if (role === 'ADMIN' && user.suspendedAt) {
    throw new AppError(400, 'Reinstate this account before making it a guard');
  }

  const previous = user.role;
  user.role = role;
  // New role takes effect on the next sign-in/refresh everywhere.
  user.tokenVersion = (user.tokenVersion ?? 0) + 1;
  await user.save();
  await recordAudit(req.user!, 'USER_ROLE_CHANGED', 'USER', user._id as mongoose.Types.ObjectId, `Changed ${user.name} (${user.email}) from ${previous === 'ADMIN' ? 'guard' : 'student'} to ${role === 'ADMIN' ? 'guard' : 'student'}`);
  res.status(200).json({ user: summarize(user) });
});

// @route  PATCH /api/admin/users/:id/suspend   body: { suspended: boolean, reason? }
// @access Admin - suspension signs the student out and withdraws pending claims
export const setUserSuspension = asyncHandler(async (req: Request, res: Response) => {
  const user = await findUserOrThrow(String(req.params.id));
  if (typeof req.body.suspended !== 'boolean') {
    throw new AppError(400, "'suspended' must be true or false");
  }
  if (user.role === 'ADMIN') {
    throw new AppError(400, 'Guards cannot be suspended - change their role first');
  }

  if (req.body.suspended) {
    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim().slice(0, 300) : '';
    user.suspendedAt = new Date();
    user.suspendedReason = reason || undefined;
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    await user.save();
    await Claim.updateMany(
      { claimant: user._id, status: 'PENDING' },
      { $set: { status: 'WITHDRAWN', decidedAt: new Date(), decisionNote: 'Account suspended.' } }
    );
    await recordAudit(req.user!, 'USER_SUSPENDED', 'USER', user._id as mongoose.Types.ObjectId, `Suspended ${user.name} (${user.email})${reason ? ` - ${reason}` : ''}`);
  } else {
    user.suspendedAt = undefined;
    user.suspendedReason = undefined;
    await user.save();
    await recordAudit(req.user!, 'USER_REINSTATED', 'USER', user._id as mongoose.Types.ObjectId, `Reinstated ${user.name} (${user.email})`);
  }

  res.status(200).json({ user: summarize(user) });
});
