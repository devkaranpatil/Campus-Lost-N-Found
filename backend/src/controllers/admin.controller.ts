import { Request, Response } from 'express';
import asyncHandler from 'express-async-handler';
import mongoose from 'mongoose';
import Claim from '../models/Claim.model';
import Item, { DISPOSAL_OUTCOMES, type DisposalOutcome } from '../models/Item.model';
import AuditLog from '../models/AuditLog.model';
import { AppError } from '../utils/AppError';
import { completeHandoverFor } from './claim.controller';
import { notify } from '../services/notification.service';
import { recordAudit } from '../services/audit.service';
import { buildAnalytics } from '../services/analytics.service';

const findItemOrThrow = async (id: string) => {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(400, 'Invalid item id');
  }
  const item = await Item.findById(id);
  if (!item) {
    throw new AppError(404, 'Item not found');
  }
  return item;
};

const findPickupClaim = async (rawCode: string) => {
  const code = rawCode.trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) {
    throw new AppError(400, 'Pickup codes are 6 letters and numbers');
  }
  const claim = await Claim.findOne({ pickupCode: code, status: 'ACCEPTED', completedAt: { $exists: false } });
  if (!claim) {
    throw new AppError(404, 'No claim is waiting for that pickup code');
  }
  return { claim, code };
};

// @route  GET /api/admin/pickup/:code
// @access Admin - look up who a pickup code belongs to before handing over
export const lookupPickup = asyncHandler(async (req: Request, res: Response) => {
  const { claim } = await findPickupClaim(String(req.params.code));
  await claim.populate([
    { path: 'claimant', select: 'name email' },
    { path: 'item', select: 'title type category location status custody image images verificationQuestion verificationSecret' },
  ]);
  res.status(200).json({ claim });
});

// @route  POST /api/admin/pickup/:code/complete
// @access Admin - hand the item over and mark it returned
export const completePickup = asyncHandler(async (req: Request, res: Response) => {
  const { claim, code } = await findPickupClaim(String(req.params.code));
  const item = await completeHandoverFor(claim, code, req.user!);
  res.status(200).json({ item });
});

// @route  PATCH /api/admin/items/:id/desk
// @access Admin - the found item has been handed in at the guard desk
export const markAtDesk = asyncHandler(async (req: Request, res: Response) => {
  const item = await findItemOrThrow(String(req.params.id));
  if (item.type !== 'FOUND') {
    throw new AppError(400, 'Only found items can be held at the desk');
  }
  if (!['OPEN', 'CLAIMED'].includes(item.status)) {
    throw new AppError(400, 'Only open or claimed items can be received at the desk');
  }
  if (item.custody === 'AT_DESK') {
    throw new AppError(400, 'This item is already at the desk');
  }

  item.custody = 'AT_DESK';
  item.deskReceivedAt = new Date();
  item.deskReceivedBy = req.user!._id as mongoose.Types.ObjectId;
  await item.save();

  await recordAudit(req.user!, 'ITEM_AT_DESK', 'ITEM', item._id as mongoose.Types.ObjectId, `Received "${item.title}" at the guard desk`);

  // Whoever is waiting for it should know where to collect it.
  const accepted = await Claim.findOne({ item: item._id, status: 'ACCEPTED', completedAt: { $exists: false } });
  if (accepted) {
    await notify({
      recipient: accepted.claimant,
      type: 'ITEM_AT_DESK',
      title: 'Your item is at the guard desk',
      message: `"${item.title}" is waiting at the guard desk. Bring your pickup code and ID.`,
      link: '/claims',
      sourceItem: item._id as mongoose.Types.ObjectId,
      claim: accepted._id as mongoose.Types.ObjectId,
      email: true,
    });
  }

  res.status(200).json({ item });
});

// @route  PATCH /api/admin/items/:id/dispose   body: { outcome: DONATED|DISPOSED, note? }
// @access Admin - closes out an archived, unclaimed found item
export const disposeItem = asyncHandler(async (req: Request, res: Response) => {
  const item = await findItemOrThrow(String(req.params.id));
  if (item.status !== 'ARCHIVED') {
    throw new AppError(400, 'Only archived (unclaimed) items can be donated or disposed of');
  }
  const outcome = String(req.body.outcome || '') as DisposalOutcome;
  if (!DISPOSAL_OUTCOMES.includes(outcome)) {
    throw new AppError(400, "Outcome must be 'DONATED' or 'DISPOSED'");
  }
  const note = typeof req.body.note === 'string' ? req.body.note.trim().slice(0, 300) : undefined;

  item.disposal = { outcome, note, at: new Date(), by: req.user!._id as mongoose.Types.ObjectId };
  await item.save();

  await recordAudit(req.user!, 'ITEM_DISPOSED', 'ITEM', item._id as mongoose.Types.ObjectId, `${outcome === 'DONATED' ? 'Donated' : 'Disposed of'} unclaimed "${item.title}"${note ? ` - ${note}` : ''}`);
  res.status(200).json({ item });
});

// @route  GET /api/admin/analytics
// @access Admin
export const getAnalytics = asyncHandler(async (_req: Request, res: Response) => {
  res.status(200).json(await buildAnalytics());
});

// @route  GET /api/admin/audit?page=1&limit=50
// @access Admin
export const getAuditLog = asyncHandler(async (req: Request, res: Response) => {
  const rawPage = Number(req.query.page);
  const rawLimit = Number(req.query.limit);
  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const limit = Number.isInteger(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 50;

  const [entries, total] = await Promise.all([
    AuditLog.find()
      .populate('actor', 'name role')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    AuditLog.countDocuments(),
  ]);

  res.status(200).json({ entries, page, total, totalPages: Math.max(Math.ceil(total / limit), 1) });
});
