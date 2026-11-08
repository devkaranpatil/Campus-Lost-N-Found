import { Request, Response } from 'express';
import asyncHandler from 'express-async-handler';
import mongoose from 'mongoose';
import Notification from '../models/Notification.model';
import { AppError } from '../utils/AppError';
import { addSubscriber } from '../services/liveEvents.service';

const itemSelect = 'title type category location status image';

export const getMyNotifications = asyncHandler(async (req: Request, res: Response) => {
  const [notifications, unreadCount] = await Promise.all([
    Notification.find({ recipient: req.user!._id })
      .populate('sourceItem', itemSelect)
      .populate('matchedItem', itemSelect)
      .sort({ createdAt: -1 })
      .limit(100),
    // Counted separately so alerts beyond the 100 shown still count as unread.
    Notification.countDocuments({ recipient: req.user!._id, readAt: { $exists: false } }),
  ]);
  res.status(200).json({ notifications, unreadCount });
});

export const markNotificationRead = asyncHandler(async (req: Request, res: Response) => {
  const id = String(req.params.id);
  if (!mongoose.Types.ObjectId.isValid(id)) throw new AppError(400, 'Invalid notification id');
  const notification = await Notification.findOneAndUpdate(
    { _id: id, recipient: req.user!._id },
    { $set: { readAt: new Date() } },
    { returnDocument: 'after' }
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

const HEARTBEAT_MS = 25_000;

// @route  GET /api/notifications/stream
// @access Private - Server-Sent Events: `notification` and `message` events.
// Clients read it with fetch() so the Authorization header can be sent.
export const streamNotifications = (req: Request, res: Response) => {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
  res.write('retry: 5000\n\n');
  res.write(`event: ready\ndata: {}\n\n`);

  const unsubscribe = addSubscriber(String(req.user!._id), res);
  const heartbeat = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS);

  req.on('close', () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
};
