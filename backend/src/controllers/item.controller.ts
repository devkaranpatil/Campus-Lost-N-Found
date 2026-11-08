import { Request, Response } from 'express';
import asyncHandler from 'express-async-handler';
import mongoose from 'mongoose';
import Claim from '../models/Claim.model';
import Item, { MAX_ITEM_IMAGES, type IItem, type ItemImage } from '../models/Item.model';
import type { IUser } from '../models/User.model';
import { AppError } from '../utils/AppError';
import { isOwnerOrAdmin } from '../utils/permissions';
import { validateItemInput } from '../validators/item.validator';
import { getUploadedImages } from '../middleware/upload.middleware';
import { createMatchAlerts } from '../services/matching.service';
import { deleteItemImage, itemImages, saveItemImage } from '../services/imageStorage.service';
import { removeItem } from '../services/itemRemoval.service';
import { recordAudit } from '../services/audit.service';

const reporterSelect = 'name email role';
const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 100;

const getParamId = (req: Request) => String(req.params.id);

type ItemFilter = Record<string, unknown> & {
  itemDate?: { $gte?: Date; $lte?: Date };
};

/** Fields only the reporter and guards may see. */
const PRIVATE_FIELDS = [
  'claimedBy',
  'returnedTo',
  'verificationSecret',
  'disposal',
  'deskReceivedBy',
  'expiryReminderSentAt',
] as const;

/**
 * Strips fields a viewer is not allowed to see:
 * - anonymous visitors don't get the reporter's email (signed-in students
 *   do, so they can contact the reporter),
 * - only the reporter or a guard sees who claimed / received the item, the
 *   verification answer and desk/disposal details.
 * Also normalises photos so every item has an `images` array.
 */
export const serializeItem = (item: IItem, viewer?: IUser) => {
  const data = item.toObject() as Record<string, unknown> & {
    reporter?: Record<string, unknown>;
  };

  data.images = itemImages(item).map(({ url, publicId }) => ({ url, publicId }));
  if (!viewer && data.reporter && typeof data.reporter === 'object') {
    delete data.reporter.email;
  }
  if (!viewer || !isOwnerOrAdmin(item.reporter, viewer)) {
    for (const field of PRIVATE_FIELDS) delete data[field];
  }
  return data;
};

const serializeItems = (items: IItem[], viewer?: IUser) =>
  items.map((item) => serializeItem(item, viewer));

const readPagination = (query: Request['query']) => {
  const rawPage = Number(query.page);
  const rawLimit = Number(query.limit);
  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const limit = Number.isInteger(rawLimit)
    ? Math.min(Math.max(rawLimit, 1), MAX_PAGE_SIZE)
    : DEFAULT_PAGE_SIZE;
  return { page, limit };
};

const buildItemFilter = (query: Request['query']) => {
  const filter: ItemFilter = {};

  if (typeof query.type === 'string' && query.type) filter.type = query.type;
  if (typeof query.category === 'string' && query.category) {
    filter.category = query.category;
  }
  if (typeof query.location === 'string' && query.location) {
    filter.location = query.location;
  }
  if (typeof query.status === 'string' && query.status) {
    filter.status = query.status;
  }
  if (typeof query.custody === 'string' && query.custody) {
    filter.custody = query.custody;
  }

  if (typeof query.search === 'string' && query.search.trim()) {
    filter.$text = { $search: query.search.trim() };
  }

  const dateFilter: { $gte?: Date; $lte?: Date } = {};
  if (typeof query.fromDate === 'string' && query.fromDate) {
    const fromDate = new Date(query.fromDate);
    if (!Number.isNaN(fromDate.getTime())) dateFilter.$gte = fromDate;
  }
  if (typeof query.toDate === 'string' && query.toDate) {
    const toDate = new Date(query.toDate);
    if (!Number.isNaN(toDate.getTime())) dateFilter.$lte = toDate;
  }
  if (Object.keys(dateFilter).length > 0) filter.itemDate = dateFilter;

  return filter;
};

/** Loads an item by the `:id` param, or throws 400/404. */
const findItemOrThrow = async (req: Request) => {
  const id = getParamId(req);

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(400, 'Invalid item id');
  }

  const item = await Item.findById(id);
  if (!item) {
    throw new AppError(404, 'Item not found');
  }
  return item;
};

/** A verification question is pointless without the answer to compare against. */
const assertVerificationComplete = (item: IItem) => {
  if (item.verificationQuestion && !item.verificationSecret) {
    throw new AppError(400, 'Add the expected answer for your verification question');
  }
};

/** Image ids to drop on edit: JSON array or comma-separated string (FormData friendly). */
const readRemovedImageIds = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value !== 'string' || !value.trim()) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.map(String);
  } catch {
    // fall through to comma-separated
  }
  return value.split(',').map((id) => id.trim()).filter(Boolean);
};

/** Keeps the legacy `image` field equal to the first photo. */
const setImages = (item: IItem, images: ItemImage[]) => {
  item.images = images;
  item.image = images[0];
};

// @route  GET /api/items?page=1&limit=50&type=&category=&...
// @access Public (optional auth)
export const getItems = asyncHandler(async (req: Request, res: Response) => {
  const filter = buildItemFilter(req.query);
  const { page, limit } = readPagination(req.query);

  const [items, total] = await Promise.all([
    Item.find(filter)
      .populate('reporter', reporterSelect)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Item.countDocuments(filter),
  ]);

  res.status(200).json({
    items: serializeItems(items, req.user),
    page,
    limit,
    total,
    totalPages: Math.max(Math.ceil(total / limit), 1),
  });
});

// @route  GET /api/items/recent
// @access Public (optional auth)
export const getRecentItems = asyncHandler(
  async (req: Request, res: Response) => {
    const rawLimit = Number(req.query.limit);
    const limit = Number.isInteger(rawLimit)
      ? Math.min(Math.max(rawLimit, 1), 24)
      : 8;

    const items = await Item.find({ status: 'OPEN' })
      .populate('reporter', reporterSelect)
      .sort({ createdAt: -1 })
      .limit(limit);

    res.status(200).json({ items: serializeItems(items, req.user) });
  }
);

// @route  GET /api/items/search?q=...
// @access Public (optional auth)
export const searchItems = asyncHandler(async (req: Request, res: Response) => {
  if (typeof req.query.q !== 'string' || !req.query.q.trim()) {
    throw new AppError(400, 'Search term is required');
  }

  const items = await Item.find(
    { $text: { $search: req.query.q.trim() } },
    { score: { $meta: 'textScore' } }
  )
    .populate('reporter', reporterSelect)
    .sort({ score: { $meta: 'textScore' }, createdAt: -1 })
    .limit(MAX_PAGE_SIZE);

  res.status(200).json({ items: serializeItems(items, req.user) });
});

// @route  GET /api/items/my
// @access Private
export const getMyItems = asyncHandler(async (req: Request, res: Response) => {
  const items = await Item.find({ reporter: req.user!._id })
    .populate('reporter', reporterSelect)
    .sort({ createdAt: -1 });

  res.status(200).json({ items: serializeItems(items, req.user) });
});

// @route  GET /api/items/:id
// @access Public (optional auth)
export const getItemById = asyncHandler(async (req: Request, res: Response) => {
  const item = await findItemOrThrow(req);
  await item.populate('reporter', reporterSelect);

  res.status(200).json({ item: serializeItem(item, req.user) });
});

// @route  POST /api/items  (multipart: fields + up to 4 `images`)
// @access Private, verified email
export const createItem = asyncHandler(async (req: Request, res: Response) => {
  const { valid, errors, data } = validateItemInput(req.body);
  if (!valid) {
    throw new AppError(400, errors.join(', '));
  }

  const files = getUploadedImages(req.files);
  if (files.length > MAX_ITEM_IMAGES) {
    throw new AppError(400, `You can add at most ${MAX_ITEM_IMAGES} photos`);
  }
  const images = await Promise.all(files.map(saveItemImage));

  const item = new Item({
    ...data,
    reporter: req.user!._id,
    lastActiveAt: new Date(),
  });
  setImages(item, images);
  assertVerificationComplete(item);
  await item.save();

  const matchAlertsCreated = await createMatchAlerts(item);
  await item.populate('reporter', reporterSelect);
  res.status(201).json({ item: serializeItem(item, req.user), matchAlertsCreated });
});

// @route  PATCH /api/items/:id  (multipart; `removeImageIds` drops existing photos)
// @access Private
export const updateItem = asyncHandler(async (req: Request, res: Response) => {
  const item = await findItemOrThrow(req);

  if (!isOwnerOrAdmin(item.reporter, req.user!)) {
    throw new AppError(403, 'You can only update your own reports');
  }

  const { valid, errors, data } = validateItemInput(req.body, {
    partial: true,
  });
  if (!valid) {
    throw new AppError(400, errors.join(', '));
  }

  Object.assign(item, data);
  assertVerificationComplete(item);

  const removeIds = new Set(readRemovedImageIds(req.body.removeImageIds));
  const current = itemImages(item);
  const kept = current.filter((image) => !removeIds.has(image.publicId));
  const removed = current.filter((image) => removeIds.has(image.publicId));
  const files = getUploadedImages(req.files);
  if (kept.length + files.length > MAX_ITEM_IMAGES) {
    throw new AppError(400, `A report can have at most ${MAX_ITEM_IMAGES} photos`);
  }
  const added = await Promise.all(files.map(saveItemImage));
  setImages(item, [...kept, ...added]);

  await item.save();
  // Only drop old files once the new set is safely saved.
  await Promise.all(removed.map((image) => deleteItemImage(image)));

  await item.populate('reporter', reporterSelect);
  res.status(200).json({ item: serializeItem(item, req.user) });
});

// @route  DELETE /api/items/:id
// @access Private
export const deleteItem = asyncHandler(async (req: Request, res: Response) => {
  const item = await findItemOrThrow(req);

  if (!isOwnerOrAdmin(item.reporter, req.user!)) {
    throw new AppError(403, 'You can only delete your own reports');
  }

  await removeItem(item, req.user!._id as mongoose.Types.ObjectId, 'Report was removed.');
  await recordAudit(req.user!, 'ITEM_DELETED', 'ITEM', item._id as mongoose.Types.ObjectId, `Deleted ${item.type.toLowerCase()} report "${item.title}"`);
  res.status(200).json({ message: 'Item report deleted successfully' });
});

// Claiming goes through the Claim model (see claim.controller.ts /
// /api/claims): a pending -> accepted/rejected review by the reporter.
// item.claimedBy is populated by claim.controller.acceptClaim.

// @route  PATCH /api/items/:id/return
// @access Private
export const markItemReturned = asyncHandler(
  async (req: Request, res: Response) => {
    const item = await findItemOrThrow(req);

    if (!isOwnerOrAdmin(item.reporter, req.user!)) {
      throw new AppError(403, 'You can only return your own reports');
    }

    if (item.status !== 'CLAIMED') {
      throw new AppError(400, 'Item must be claimed before it can be returned');
    }

    const name =
      typeof req.body.name === 'string' && req.body.name.trim()
        ? req.body.name.trim()
        : item.claimedBy?.studentName || '';

    if (!name) {
      throw new AppError(400, 'Recipient name is required');
    }

    const now = new Date();
    item.status = 'RETURNED';
    item.returnedTo = {
      name,
      email:
        typeof req.body.email === 'string' ? req.body.email.trim() : undefined,
      studentId:
        typeof req.body.studentId === 'string'
          ? req.body.studentId.trim()
          : item.claimedBy?.rollNumber,
      phone:
        typeof req.body.phone === 'string'
          ? req.body.phone.trim()
          : item.claimedBy?.contactNumber,
      returnDate: now,
    };

    await item.save();
    // Close the accepted claim's handover too.
    await Claim.updateOne(
      { item: item._id, status: 'ACCEPTED', completedAt: { $exists: false } },
      { $set: { completedAt: now, completedBy: req.user!._id } }
    );
    await recordAudit(req.user!, 'ITEM_RETURNED', 'ITEM', item._id as mongoose.Types.ObjectId, `Marked "${item.title}" returned to ${name}`);

    await item.populate('reporter', reporterSelect);
    res.status(200).json({ item: serializeItem(item, req.user) });
  }
);

// @route  PATCH /api/items/:id/status
// @access Private
export const updateItemStatus = asyncHandler(
  async (req: Request, res: Response) => {
    const item = await findItemOrThrow(req);

    if (!isOwnerOrAdmin(item.reporter, req.user!)) {
      throw new AppError(403, 'You can only update your own report status');
    }

    // CLAIMED is intentionally excluded here - an item can only move to
    // CLAIMED by a claim being accepted (see claim.controller.acceptClaim).
    // ARCHIVED is set by the expiry sweep. This endpoint is a manual
    // override for the reporter/admin to reopen or correct a report.
    if (!['OPEN', 'RETURNED'].includes(String(req.body.status))) {
      throw new AppError(
        400,
        'Status can only be set to OPEN or RETURNED here; CLAIMED happens by accepting a claim'
      );
    }

    const previous = item.status;
    item.status = req.body.status;

    if (req.body.status === 'OPEN') {
      item.claimedBy = undefined;
      item.returnedTo = undefined;
      item.archivedAt = undefined;
      item.disposal = undefined;
      item.expiryReminderSentAt = undefined;
      item.lastActiveAt = new Date();
    }
    await item.save();
    await recordAudit(req.user!, 'ITEM_STATUS_CHANGED', 'ITEM', item._id as mongoose.Types.ObjectId, `Changed "${item.title}" from ${previous} to ${item.status}`);

    await item.populate('reporter', reporterSelect);
    res.status(200).json({ item: serializeItem(item, req.user) });
  }
);

// @route  PATCH /api/items/:id/renew
// @access Private - restarts the expiry clock of an open report
export const renewItem = asyncHandler(async (req: Request, res: Response) => {
  const item = await findItemOrThrow(req);

  if (!isOwnerOrAdmin(item.reporter, req.user!)) {
    throw new AppError(403, 'You can only renew your own reports');
  }
  if (item.status !== 'OPEN') {
    throw new AppError(400, 'Only open reports can be kept open - reopen archived ones instead');
  }

  item.lastActiveAt = new Date();
  item.expiryReminderSentAt = undefined;
  await item.save();

  await item.populate('reporter', reporterSelect);
  res.status(200).json({ item: serializeItem(item, req.user) });
});

// @route  GET /api/items/map-summary?type=LOST|FOUND&status=OPEN|ALL&days=30
// @access Public - counts per campus location for the heat maps
export const getMapSummary = asyncHandler(async (req: Request, res: Response) => {
  const match: Record<string, unknown> = {};
  if (req.query.type === 'LOST' || req.query.type === 'FOUND') match.type = req.query.type;
  // Students see open reports by default; guards ask for status=ALL.
  const status = typeof req.query.status === 'string' ? req.query.status : 'OPEN';
  if (status !== 'ALL') {
    if (!['OPEN', 'CLAIMED', 'RETURNED', 'ARCHIVED'].includes(status)) {
      throw new AppError(400, 'Unknown status');
    }
    match.status = status;
  }
  const days = Number(req.query.days);
  if (Number.isInteger(days) && days > 0) {
    match.createdAt = { $gte: new Date(Date.now() - Math.min(days, 3650) * 86_400_000) };
  }

  const rows = await Item.aggregate<{ _id: string; total: number; lost: number; found: number }>([
    { $match: match },
    {
      $group: {
        _id: '$location',
        total: { $sum: 1 },
        lost: { $sum: { $cond: [{ $eq: ['$type', 'LOST'] }, 1, 0] } },
        found: { $sum: { $cond: [{ $eq: ['$type', 'FOUND'] }, 1, 0] } },
      },
    },
    { $sort: { total: -1 } },
  ]);

  res.status(200).json({
    locations: rows.map((row) => ({ location: row._id, total: row.total, lost: row.lost, found: row.found })),
  });
});
