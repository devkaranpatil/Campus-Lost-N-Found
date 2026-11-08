import { Request, Response } from 'express';
import asyncHandler from 'express-async-handler';
import mongoose from 'mongoose';
import { randomInt } from 'crypto';
import Claim, { type IClaim } from '../models/Claim.model';
import Item from '../models/Item.model';
import Message from '../models/Message.model';
import Notification from '../models/Notification.model';
import { AppError } from '../utils/AppError';
import { isOwnerOrAdmin, refId } from '../utils/permissions';
import { validateClaimInput } from '../validators/claim.validator';
import { notify } from '../services/notification.service';
import { recordAudit } from '../services/audit.service';
import { publishToUser } from '../services/liveEvents.service';
import { getMaxDailyClaims, getMaxPendingClaims } from '../config/env';

const claimantSelect = 'name email role';
const itemSummarySelect = 'title type category location status image images reporter contactInfo custody verificationQuestion';

const getParamId = (req: Request, key = 'id') => String(req.params[key]);

// No 0/O/1/I so codes read cleanly off a phone screen.
const PICKUP_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const generatePickupCode = () =>
  Array.from({ length: 6 }, () => PICKUP_ALPHABET[randomInt(PICKUP_ALPHABET.length)]).join('');

/** Loads a claim and its item, or throws 400/404. */
const findClaimWithItem = async (req: Request) => {
  const id = getParamId(req);
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(400, 'Invalid claim id');
  }
  const claim = await Claim.findById(id);
  if (!claim) {
    throw new AppError(404, 'Claim not found');
  }
  const item = await Item.findById(claim.item);
  return { claim, item };
};

// @route  POST /api/claims
// @access Private, verified email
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
  if (item.verificationQuestion && !data.verificationAnswer) {
    throw new AppError(400, `Please answer the reporter's question: ${item.verificationQuestion}`);
  }

  const existingPending = await Claim.findOne({
    item: item._id,
    claimant: req.user!._id,
    status: 'PENDING',
  });
  if (existingPending) {
    throw new AppError(400, 'You already have a pending claim on this item');
  }

  // Abuse limits: a few open claims at a time, and a daily cap.
  const [pendingCount, recentCount] = await Promise.all([
    Claim.countDocuments({ claimant: req.user!._id, status: 'PENDING' }),
    Claim.countDocuments({ claimant: req.user!._id, createdAt: { $gte: new Date(Date.now() - 86_400_000) } }),
  ]);
  if (pendingCount >= getMaxPendingClaims()) {
    throw new AppError(429, `You can have at most ${getMaxPendingClaims()} pending claims at a time. Wait for a decision or withdraw one.`);
  }
  if (recentCount >= getMaxDailyClaims()) {
    throw new AppError(429, `You've reached today's limit of ${getMaxDailyClaims()} claims. Try again tomorrow.`);
  }

  const claim = await Claim.create({
    ...data,
    item: item._id,
    claimant: req.user!._id,
    status: 'PENDING',
  });

  await notify({
    recipient: item.reporter,
    type: 'CLAIM_RECEIVED',
    title: 'New claim on your report',
    message: `${data.studentName} says "${item.title}" is theirs. Review the claim.`,
    link: `/items/${String(item._id)}/manage`,
    sourceItem: item._id as mongoose.Types.ObjectId,
    claim: claim._id as mongoose.Types.ObjectId,
    email: true,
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

    if (!isOwnerOrAdmin(item.reporter, req.user!)) {
      throw new AppError(403, 'Only the reporter can view claims on this item');
    }

    // The pickup code is the claimant's proof - the reporter never sees it.
    const claims = await Claim.find({ item: item._id })
      .select('-pickupCode')
      .populate('claimant', claimantSelect)
      .sort({ createdAt: -1 });

    res.status(200).json({ claims });
  }
);

// @route  PATCH /api/claims/:id/accept
// @access Private (report owner or admin only)
export const acceptClaim = asyncHandler(async (req: Request, res: Response) => {
  const { claim, item } = await findClaimWithItem(req);
  if (!item) {
    throw new AppError(404, 'Item not found');
  }

  if (!isOwnerOrAdmin(item.reporter, req.user!)) {
    throw new AppError(403, 'Only the reporter can accept claims on this item');
  }

  if (claim.status !== 'PENDING') {
    throw new AppError(400, 'Only pending claims can be accepted');
  }

  const now = new Date();

  // Both steps are conditional updates, so two concurrent accepts on the
  // same item can't both win: only one request finds the item still OPEN.
  const claimedItem = await Item.findOneAndUpdate(
    { _id: item._id, status: 'OPEN' },
    {
      $set: {
        status: 'CLAIMED',
        claimedBy: {
          studentName: claim.studentName,
          contactNumber: claim.contactNumber,
          rollNumber: claim.rollNumber,
          studyYear: claim.studyYear,
          claimedDate: now,
        },
      },
    },
    { returnDocument: 'after' }
  );
  if (!claimedItem) {
    throw new AppError(400, 'This item is no longer open for claims');
  }

  const acceptedClaim = await Claim.findOneAndUpdate(
    { _id: claim._id, status: 'PENDING' },
    {
      $set: {
        status: 'ACCEPTED',
        decidedBy: req.user!._id,
        decidedAt: now,
        pickupCode: generatePickupCode(),
      },
    },
    { returnDocument: 'after' }
  );
  if (!acceptedClaim) {
    // The claimant withdrew in the meantime - put the item back.
    await Item.updateOne(
      { _id: item._id, status: 'CLAIMED' },
      { $set: { status: 'OPEN' }, $unset: { claimedBy: 1 } }
    );
    throw new AppError(400, 'Only pending claims can be accepted');
  }

  // Any other pending claims on this item are now moot.
  const others = await Claim.find({ item: item._id, status: 'PENDING', _id: { $ne: claim._id } });
  await Claim.updateMany(
    { _id: { $in: others.map((other) => other._id) } },
    { $set: { status: 'REJECTED', decidedAt: now, decisionNote: 'Item was claimed by another student.' } }
  );

  const atDesk = claimedItem.custody === 'AT_DESK';
  await notify({
    recipient: acceptedClaim.claimant,
    type: 'CLAIM_ACCEPTED',
    title: 'Your claim was accepted',
    message: atDesk
      ? `Your claim on "${item.title}" was accepted. Collect it from the guard desk with your pickup code.`
      : `Your claim on "${item.title}" was accepted. Arrange the handover and show your pickup code.`,
    link: '/claims',
    sourceItem: item._id as mongoose.Types.ObjectId,
    claim: acceptedClaim._id as mongoose.Types.ObjectId,
    email: true,
  });
  await Promise.all(
    others.map((other) =>
      notify({
        recipient: other.claimant,
        type: 'CLAIM_REJECTED',
        title: 'Claim not accepted',
        message: `"${item.title}" was claimed by another student.`,
        link: '/claims',
        sourceItem: item._id as mongoose.Types.ObjectId,
        claim: other._id as mongoose.Types.ObjectId,
      })
    )
  );
  await recordAudit(req.user!, 'CLAIM_ACCEPTED', 'CLAIM', acceptedClaim._id as mongoose.Types.ObjectId, `Accepted ${acceptedClaim.studentName}'s claim on "${item.title}"`);

  const populatedClaim = await acceptedClaim.populate([
    { path: 'claimant', select: claimantSelect },
    { path: 'item', select: itemSummarySelect },
  ]);
  // The reporter receives the claim back without the claimant's pickup code.
  const claimJson = populatedClaim.toObject() as unknown as Record<string, unknown>;
  delete claimJson.pickupCode;

  await claimedItem.populate('reporter', 'name email role');
  res.status(200).json({ claim: claimJson, item: claimedItem });
});

// @route  PATCH /api/claims/:id/reject
// @access Private (report owner or admin only)
export const rejectClaim = asyncHandler(async (req: Request, res: Response) => {
  const { claim, item } = await findClaimWithItem(req);
  if (!item) {
    throw new AppError(404, 'Item not found');
  }

  if (!isOwnerOrAdmin(item.reporter, req.user!)) {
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

  await notify({
    recipient: claim.claimant,
    type: 'CLAIM_REJECTED',
    title: 'Claim not accepted',
    message: decisionNote
      ? `Your claim on "${item.title}" wasn't accepted: ${decisionNote}`
      : `Your claim on "${item.title}" wasn't accepted.`,
    link: '/claims',
    sourceItem: item._id as mongoose.Types.ObjectId,
    claim: claim._id as mongoose.Types.ObjectId,
    email: true,
  });
  await recordAudit(req.user!, 'CLAIM_REJECTED', 'CLAIM', claim._id as mongoose.Types.ObjectId, `Rejected ${claim.studentName}'s claim on "${item.title}"`);

  const populatedClaim = await claim.populate([
    { path: 'claimant', select: claimantSelect },
    { path: 'item', select: itemSummarySelect },
  ]);

  res.status(200).json({ claim: populatedClaim });
});

// @route  DELETE /api/claims/:id
// @access Private (the claimant only)
export const withdrawClaim = asyncHandler(async (req: Request, res: Response) => {
  const { claim } = await findClaimWithItem(req);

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

/**
 * Completes an accepted claim's handover after checking the claimant's
 * pickup code, marking the item RETURNED. Used by the reporter (direct
 * handover) and by guards at the desk.
 */
export const completeHandoverFor = async (
  claim: IClaim,
  pickupCode: string,
  actor: NonNullable<Request['user']>
) => {
  if (claim.status !== 'ACCEPTED' || claim.completedAt) {
    throw new AppError(400, 'This claim is not waiting for a handover');
  }
  if (!claim.pickupCode || claim.pickupCode !== pickupCode.trim().toUpperCase()) {
    throw new AppError(400, 'That pickup code does not match');
  }

  const now = new Date();
  const item = await Item.findOneAndUpdate(
    { _id: claim.item, status: 'CLAIMED' },
    {
      $set: {
        status: 'RETURNED',
        returnedTo: {
          name: claim.studentName,
          studentId: claim.rollNumber,
          phone: claim.contactNumber,
          returnDate: now,
        },
      },
    },
    { returnDocument: 'after' }
  );
  if (!item) {
    throw new AppError(400, 'The item is not in a claimed state');
  }

  claim.completedAt = now;
  claim.completedBy = actor._id as mongoose.Types.ObjectId;
  await claim.save();

  await notify({
    recipient: claim.claimant,
    type: 'ITEM_RETURNED',
    title: 'Item handed over',
    message: `"${item.title}" is marked as returned to you. Glad it found its way back!`,
    link: '/claims',
    sourceItem: item._id as mongoose.Types.ObjectId,
    claim: claim._id as mongoose.Types.ObjectId,
  });
  await recordAudit(actor, 'HANDOVER_COMPLETED', 'CLAIM', claim._id as mongoose.Types.ObjectId, `Handed "${item.title}" to ${claim.studentName} (pickup code checked)`);
  return item;
};

// @route  POST /api/claims/:id/complete   body: { pickupCode }
// @access Private (report owner or admin)
export const completeHandover = asyncHandler(async (req: Request, res: Response) => {
  const { claim, item } = await findClaimWithItem(req);
  if (!item) {
    throw new AppError(404, 'Item not found');
  }
  if (!isOwnerOrAdmin(item.reporter, req.user!)) {
    throw new AppError(403, 'Only the reporter or a guard can complete a handover');
  }

  const pickupCode = typeof req.body.pickupCode === 'string' ? req.body.pickupCode : '';
  const returned = await completeHandoverFor(claim, pickupCode, req.user!);
  res.status(200).json({ item: returned });
});

// ---------------------------------------------------------------------------
// Message threads: claimant <-> reporter, readable by guards.
// ---------------------------------------------------------------------------

const assertThreadAccess = async (req: Request) => {
  const { claim, item } = await findClaimWithItem(req);
  const userId = String(req.user!._id);
  const isClaimant = claim.claimant.toString() === userId;
  const isReporter = item ? refId(item.reporter) === userId : false;
  if (!isClaimant && !isReporter && req.user!.role !== 'ADMIN') {
    throw new AppError(403, 'You are not part of this conversation');
  }
  return { claim, item, isClaimant, isReporter };
};

// @route  GET /api/claims/:id/messages
// @access Private (claimant, reporter or admin)
export const getClaimMessages = asyncHandler(async (req: Request, res: Response) => {
  const { claim } = await assertThreadAccess(req);

  const messages = await Message.find({ claim: claim._id })
    .populate('sender', 'name role')
    .sort({ createdAt: 1 })
    .limit(500);

  // Opening the thread marks the other side's messages as read.
  await Message.updateMany(
    { claim: claim._id, sender: { $ne: req.user!._id }, readAt: { $exists: false } },
    { $set: { readAt: new Date() } }
  );

  res.status(200).json({ messages });
});

// @route  POST /api/claims/:id/messages   body: { body }
// @access Private (claimant or reporter; verified email)
export const sendClaimMessage = asyncHandler(async (req: Request, res: Response) => {
  const { claim, item, isClaimant, isReporter } = await assertThreadAccess(req);
  if (!item) {
    throw new AppError(400, 'This report no longer exists');
  }
  if (!isClaimant && !isReporter) {
    throw new AppError(403, 'Guards can read but not post in claim conversations');
  }
  if (!['PENDING', 'ACCEPTED'].includes(claim.status)) {
    throw new AppError(400, 'This conversation is closed');
  }

  const body = typeof req.body.body === 'string' ? req.body.body.trim() : '';
  if (!body) {
    throw new AppError(400, 'Message cannot be empty');
  }

  const message = await Message.create({ claim: claim._id, sender: req.user!._id, body: body.slice(0, 1000) });
  await message.populate('sender', 'name role');

  const recipient = isClaimant ? item.reporter : claim.claimant;
  const link = isClaimant ? `/items/${String(item._id)}/manage` : '/claims';
  publishToUser(String(recipient), 'message', { claimId: String(claim._id), message });

  // One unread "new message" alert per thread is enough - no alert spam.
  const alreadyAlerted = await Notification.exists({
    recipient,
    type: 'MESSAGE_RECEIVED',
    claim: claim._id,
    readAt: { $exists: false },
  });
  if (!alreadyAlerted) {
    await notify({
      recipient,
      type: 'MESSAGE_RECEIVED',
      title: 'New message',
      message: `${req.user!.name} sent you a message about "${item.title}".`,
      link,
      sourceItem: item._id as mongoose.Types.ObjectId,
      claim: claim._id as mongoose.Types.ObjectId,
    });
  }

  res.status(201).json({ message });
});
