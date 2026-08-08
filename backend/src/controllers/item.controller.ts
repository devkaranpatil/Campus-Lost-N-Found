/**
 * Implements route handlers for item operations.
 *
 * File: backend/src/controllers/item.controller.ts
 */

import { Request, Response } from 'express';
import asyncHandler from 'express-async-handler';
import mongoose from 'mongoose';
import { mkdir, unlink, writeFile } from 'fs/promises';
import path from 'path';
import { randomUUID } from 'crypto';
import Item, { IItem } from '../models/Item.model';
import { AppError } from '../utils/AppError';
import { validateItemInput } from '../validators/item.validator';
import { createMatchAlerts } from '../services/matching.service';

const reporterSelect = 'name email role';

const getParamId = (req: Request) => String(req.params.id);

type ItemFilter = Record<string, unknown> & {
  itemDate?: { $gte?: Date; $lte?: Date };
};

type LocalUploadResult = {
  url: string;
  publicId: string;
};

const isOwnerOrAdmin = (item: IItem, userId: string, role: string) => {
  return role === 'ADMIN' || item.reporter.toString() === userId;
};

const uploadImageBuffer = async (file: Express.Multer.File): Promise<LocalUploadResult> => {
  const extension = path.extname(file.originalname).toLowerCase() || '.jpg';
  const publicId = `${randomUUID()}${extension}`;
  const uploadsDir = path.join(process.cwd(), 'uploads', 'items');

  await mkdir(uploadsDir, { recursive: true });
  await writeFile(path.join(uploadsDir, publicId), file.buffer);

  const imageBaseUrl = process.env.IMAGE_BASE_URL || `http://localhost:${process.env.PORT || 5000}`;
  return { url: `${imageBaseUrl}/uploads/items/${publicId}`, publicId };
};

export const deleteLocalImage = async (publicId?: string) => {
  if (!publicId) return;

  try {
    await unlink(path.join(process.cwd(), 'uploads', 'items', path.basename(publicId)));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.error('Failed to delete local image:', (error as Error).message);
    }
  }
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

// @route  GET /api/items
// @access Public
export const getItems = asyncHandler(async (req: Request, res: Response) => {
  const items = await Item.find(buildItemFilter(req.query))
    .populate('reporter', reporterSelect)
    .sort({ createdAt: -1 });

  res.status(200).json({ items });
});

// @route  GET /api/items/recent
// @access Public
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

    res.status(200).json({ items });
  }
);

// @route  GET /api/items/search?q=...
// @access Public
export const searchItems = asyncHandler(async (req: Request, res: Response) => {
  if (typeof req.query.q !== 'string' || !req.query.q.trim()) {
    throw new AppError(400, 'Search term is required');
  }

  const items = await Item.find(
    { $text: { $search: req.query.q.trim() } },
    { score: { $meta: 'textScore' } }
  )
    .populate('reporter', reporterSelect)
    .sort({ score: { $meta: 'textScore' }, createdAt: -1 });

  res.status(200).json({ items });
});

// @route  GET /api/items/my
// @access Private
export const getMyItems = asyncHandler(async (req: Request, res: Response) => {
  const items = await Item.find({ reporter: req.user!._id })
    .populate('reporter', reporterSelect)
    .sort({ createdAt: -1 });

  res.status(200).json({ items });
});

// @route  GET /api/items/:id
// @access Public
export const getItemById = asyncHandler(async (req: Request, res: Response) => {
  const id = getParamId(req);

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(400, 'Invalid item id');
  }

  const item = await Item.findById(id).populate('reporter', reporterSelect);

  if (!item) {
    throw new AppError(404, 'Item not found');
  }

  res.status(200).json({ item });
});

// @route  POST /api/items
// @access Private
export const createItem = asyncHandler(async (req: Request, res: Response) => {
  const { valid, errors, data } = validateItemInput(req.body);
  if (!valid) {
    throw new AppError(400, errors.join(', '));
  }

  let image;
  if (req.file) {
    const uploaded = await uploadImageBuffer(req.file);
    image = {
      url: uploaded.url,
      publicId: uploaded.publicId,
    };
  }

  const item = await Item.create({
    ...data,
    image,
    reporter: req.user!._id,
  });

  const populatedItem = await item.populate('reporter', reporterSelect);
  const matchAlertsCreated = await createMatchAlerts(item);
  res.status(201).json({ item: populatedItem, matchAlertsCreated });
});

// @route  PATCH /api/items/:id
// @access Private
export const updateItem = asyncHandler(async (req: Request, res: Response) => {
  const id = getParamId(req);

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(400, 'Invalid item id');
  }

  const item = await Item.findById(id);
  if (!item) {
    throw new AppError(404, 'Item not found');
  }

  if (!isOwnerOrAdmin(item, String(req.user!._id), req.user!.role)) {
    throw new AppError(403, 'You can only update your own reports');
  }

  const { valid, errors, data } = validateItemInput(req.body, {
    partial: true,
  });
  if (!valid) {
    throw new AppError(400, errors.join(', '));
  }

  Object.assign(item, data);

  if (req.file) {
    const previousPublicId = item.image?.publicId;
    const uploaded = await uploadImageBuffer(req.file);
    item.image = {
      url: uploaded.url,
      publicId: uploaded.publicId,
    };
    await deleteLocalImage(previousPublicId);
  }

  await item.save();

  const populatedItem = await item.populate('reporter', reporterSelect);
  res.status(200).json({ item: populatedItem });
});

// @route  DELETE /api/items/:id
// @access Private
export const deleteItem = asyncHandler(async (req: Request, res: Response) => {
  const id = getParamId(req);

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(400, 'Invalid item id');
  }

  const item = await Item.findById(id);
  if (!item) {
    throw new AppError(404, 'Item not found');
  }

  if (!isOwnerOrAdmin(item, String(req.user!._id), req.user!.role)) {
    throw new AppError(403, 'You can only delete your own reports');
  }

  await item.deleteOne();
  await deleteLocalImage(item.image?.publicId);
  res.status(200).json({ message: 'Item report deleted successfully' });
});

// NOTE: There used to be a PATCH /api/items/:id/claim endpoint here that
// flipped an item straight to CLAIMED. That instant-claim flow has been
// replaced by the Claim model (see claim.controller.ts / /api/claims) -
// claiming now goes through a pending -> accepted/rejected review by the
// reporter instead of happening immediately. item.claimedBy below is now
// populated by claim.controller.acceptClaim once a claim is accepted.

// @route  PATCH /api/items/:id/return
// @access Private
export const markItemReturned = asyncHandler(
  async (req: Request, res: Response) => {
    const id = getParamId(req);

    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError(400, 'Invalid item id');
    }

    const item = await Item.findById(id);
    if (!item) {
      throw new AppError(404, 'Item not found');
    }

    if (!isOwnerOrAdmin(item, String(req.user!._id), req.user!.role)) {
      throw new AppError(403, 'You can only return your own reports');
    }

    if (item.status !== 'CLAIMED') {
      throw new AppError(400, 'Item must be claimed before it can be returned');
    }

    const name =
      typeof req.body.name === 'string'
        ? req.body.name.trim()
        : item.claimedBy?.studentName || '';

    if (!name) {
      throw new AppError(400, 'Recipient name is required');
    }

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
      returnDate: new Date(),
    };

    await item.save();

    const populatedItem = await item.populate('reporter', reporterSelect);
    res.status(200).json({ item: populatedItem });
  }
);

// @route  PATCH /api/items/:id/status
// @access Private
export const updateItemStatus = asyncHandler(
  async (req: Request, res: Response) => {
    const id = getParamId(req);

    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError(400, 'Invalid item id');
    }

    const item = await Item.findById(id);
    if (!item) {
      throw new AppError(404, 'Item not found');
    }

    if (!isOwnerOrAdmin(item, String(req.user!._id), req.user!.role)) {
      throw new AppError(403, 'You can only update your own report status');
    }

    // CLAIMED is intentionally excluded here - an item can only move to
    // CLAIMED by a claim being accepted (see claim.controller.acceptClaim).
    // This endpoint is a manual override for the reporter/admin to reopen
    // a report or correct its status, not a way to bypass claim review.
    if (!['OPEN', 'RETURNED'].includes(String(req.body.status))) {
      throw new AppError(
        400,
        'Status can only be set to OPEN or RETURNED here; CLAIMED happens by accepting a claim'
      );
    }

    item.status = req.body.status;

    if (req.body.status === 'OPEN') {
      item.claimedBy = undefined;
      item.returnedTo = undefined;
    }
    await item.save();

    const populatedItem = await item.populate('reporter', reporterSelect);
    res.status(200).json({ item: populatedItem });
  }
);
