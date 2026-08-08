/**
 * Implements route handlers for notification operations.
 *
 * File: backend/src/controllers/notification.controller.ts
 */

import { Request, Response } from 'express';
import asyncHandler from 'express-async-handler';
import mongoose from 'mongoose';
import Notification from '../models/Notification.model';
import { AppError } from '../utils/AppError';

const itemSelect = 'title type category location status image';

export const getMyNotifications = asyncHandler(async (req: Request, res: Response) => {
  const notifications = await Notification.find({ recipient: req.user!._id })
    .populate('sourceItem', itemSelect)
    .populate('matchedItem', itemSelect)
    .sort({ createdAt: -1 })
    .limit(100);
  const unreadCount = notifications.filter((notification) => !notification.readAt).length;
  res.status(200).json({ notifications, unreadCount });
});

export const markNotificationRead = asyncHandler(async (req: Request, res: Response) => {
  const id = String(req.params.id);
  if (!mongoose.Types.ObjectId.isValid(id)) throw new AppError(400, 'Invalid notification id');
  const notification = await Notification.findOneAndUpdate(
    { _id: id, recipient: req.user!._id },
    { $set: { readAt: new Date() } },
    { new: true }
  );
  if (!notification) throw new AppError(404, 'Notification not found');
  res.status(200).json({ notification });
});

export const markAllNotificationsRead = asyncHandler(async (req: Request, res: Response) => {
  await Notification.updateMany(
    { recipient: req.user!._id, readAt: { $exists: false } },
    { $set: { readAt: new Date() } }
  );
  res.status(200).json({ message: 'All notifications marked as read' });
});
