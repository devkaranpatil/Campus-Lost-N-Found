/**
 * Implements route handlers for claim operations.
 *
 * File: backend/src/controllers/claim.controller.ts
 */

import { Request, Response } from 'express';
import asyncHandler from 'express-async-handler';
import mongoose from 'mongoose';
import Claim from '../models/Claim.model';
import Item from '../models/Item.model';
import { AppError } from '../utils/AppError';
import { validateClaimInput } from '../validators/claim.validator';

const claimantSelect = 'name email role';
const itemSummarySelect = 'title type category location status image reporter contactInfo';

const getParamId = (req: Request, key = 'id') => String(req.params[key]);

const isOwnerOrAdmin = (reporterId: string, userId: string, role: string) =>
  role === 'ADMIN' || reporterId === userId;

// @route  POST /api/claims
// @access Private
export const createClaim = asyncHandler(async (req: Request, res: Response) => {
  const itemId = String(req.body.itemId || '');

  if (!mongoose.Types.ObjectId.isValid(itemId)) {
    throw new AppError(400, 'A valid item id is required');
  }

  const item = await Item.findById(itemId);
  if (!item) {
    throw new AppError(404, 'Item not found');
  }

  if (item.status !== 'OPEN') {
    throw new AppError(400, 'Only open reports can be claimed');
  }

  if (item.reporter.toString() === String(req.user!._id)) {
    throw new AppError(400, 'You cannot claim your own report');
  }

  const { valid, errors, data } = validateClaimInput(req.body);
  if (!valid) {
    throw new AppError(400, errors.join(', '));
  }

  const existingPending = await Claim.findOne({
    item: item._id,
    claimant: req.user!._id,
    status: 'PENDING',
  });
  if (existingPending) {
    throw new AppError(400, 'You already have a pending claim on this item');
  }

  const claim = await Claim.create({
    ...data,
    item: item._id,
    claimant: req.user!._id,
    status: 'PENDING',
  });

  const populatedClaim = await claim.populate([
    { path: 'claimant', select: claimantSelect },
    { path: 'item', select: itemSummarySelect },
  ]);

  res.status(201).json({ claim: populatedClaim });
});

// @route  GET /api/claims/my
// @access Private
export const getMyClaims = asyncHandler(async (req: Request, res: Response) => {
  const claims = await Claim.find({ claimant: req.user!._id })
    .populate({ path: 'item', select: itemSummarySelect, populate: { path: 'reporter', select: claimantSelect } })
    .sort({ createdAt: -1 });

  res.status(200).json({ claims });
});

// @route  GET /api/claims/item/:itemId
// @access Private (report owner or admin only)
export const getClaimsForItem = asyncHandler(
  async (req: Request, res: Response) => {
    const itemId = getParamId(req, 'itemId');

    if (!mongoose.Types.ObjectId.isValid(itemId)) {
      throw new AppError(400, 'Invalid item id');
    }

    const item = await Item.findById(itemId);
    if (!item) {
      throw new AppError(404, 'Item not found');
    }

    if (
      !isOwnerOrAdmin(item.reporter.toString(), String(req.user!._id), req.user!.role)
    ) {
      throw new AppError(403, 'Only the reporter can view claims on this item');
    }

    const claims = await Claim.find({ item: item._id })
      .populate('claimant', claimantSelect)
      .sort({ createdAt: -1 });

    res.status(200).json({ claims });
  }
);

// @route  PATCH /api/claims/:id/accept
// @access Private (report owner or admin only)
export const acceptClaim = asyncHandler(async (req: Request, res: Response) => {
  const id = getParamId(req);

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(400, 'Invalid claim id');
  }

  const claim = await Claim.findById(id);
  if (!claim) {
    throw new AppError(404, 'Claim not found');
  }

  const item = await Item.findById(claim.item);
  if (!item) {
    throw new AppError(404, 'Item not found');
  }

  if (
    !isOwnerOrAdmin(item.reporter.toString(), String(req.user!._id), req.user!.role)
  ) {
    throw new AppError(403, 'Only the reporter can accept claims on this item');
  }

  if (claim.status !== 'PENDING') {
    throw new AppError(400, 'Only pending claims can be accepted');
  }

  if (item.status !== 'OPEN') {
    throw new AppError(400, 'This item is no longer open for claims');
  }

  claim.status = 'ACCEPTED';
  claim.decidedBy = req.user!._id as mongoose.Types.ObjectId;
  claim.decidedAt = new Date();
  await claim.save();

  item.status = 'CLAIMED';
  item.claimedBy = {
    studentName: claim.studentName,
    contactNumber: claim.contactNumber,
    rollNumber: claim.rollNumber,
    studyYear: claim.studyYear,
    claimedDate: new Date(),
  };
  await item.save();

  // Any other pending claims on this item are now moot.
  await Claim.updateMany(
    { item: item._id, status: 'PENDING', _id: { $ne: claim._id } },
    { $set: { status: 'REJECTED', decidedAt: new Date(), decisionNote: 'Item was claimed by another student.' } }
  );

  const populatedClaim = await claim.populate([
    { path: 'claimant', select: claimantSelect },
    { path: 'item', select: itemSummarySelect },
  ]);

  res.status(200).json({ claim: populatedClaim, item });
});

// @route  PATCH /api/claims/:id/reject
// @access Private (report owner or admin only)
export const rejectClaim = asyncHandler(async (req: Request, res: Response) => {
  const id = getParamId(req);

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(400, 'Invalid claim id');
  }

  const claim = await Claim.findById(id);
  if (!claim) {
    throw new AppError(404, 'Claim not found');
  }

  const item = await Item.findById(claim.item);
  if (!item) {
    throw new AppError(404, 'Item not found');
  }

  if (
    !isOwnerOrAdmin(item.reporter.toString(), String(req.user!._id), req.user!.role)
  ) {
    throw new AppError(403, 'Only the reporter can reject claims on this item');
  }

  if (claim.status !== 'PENDING') {
    throw new AppError(400, 'Only pending claims can be rejected');
  }

  const decisionNote =
    typeof req.body.decisionNote === 'string'
      ? req.body.decisionNote.trim().slice(0, 300)
      : undefined;

  claim.status = 'REJECTED';
  claim.decisionNote = decisionNote;
  claim.decidedBy = req.user!._id as mongoose.Types.ObjectId;
  claim.decidedAt = new Date();
  await claim.save();

  const populatedClaim = await claim.populate([
    { path: 'claimant', select: claimantSelect },
    { path: 'item', select: itemSummarySelect },
  ]);

  res.status(200).json({ claim: populatedClaim });
});

// @route  DELETE /api/claims/:id
// @access Private (the claimant only)
export const withdrawClaim = asyncHandler(async (req: Request, res: Response) => {
  const id = getParamId(req);

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(400, 'Invalid claim id');
  }

  const claim = await Claim.findById(id);
  if (!claim) {
    throw new AppError(404, 'Claim not found');
  }

  if (claim.claimant.toString() !== String(req.user!._id)) {
    throw new AppError(403, 'You can only withdraw your own claim');
  }

  if (claim.status !== 'PENDING') {
    throw new AppError(400, 'Only a pending claim can be withdrawn');
  }

  claim.status = 'WITHDRAWN';
  claim.decidedAt = new Date();
  await claim.save();

  res.status(200).json({ claim });
});
