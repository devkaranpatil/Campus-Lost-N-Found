import type { Types } from 'mongoose';
import Notification, { type NotificationType } from '../models/Notification.model';
import User from '../models/User.model';
import { appUrl, sendEmailInBackground } from './email.service';
import { publishToUser } from './liveEvents.service';
import { sendPushToUser } from './push.service';
import { wantsAlert } from './notificationPrefs';

type Ref = Types.ObjectId | string;

export interface NotifyInput {
  recipient: Ref;
  type: NotificationType;
  title: string;
  message: string;
  link: string;
  sourceItem: Ref;
  matchedItem?: Ref;
  claim?: Ref;
  /** Also email the recipient (in the background). */
  email?: boolean;
}

/**
 * Creates an in-app alert, pushes it to the recipient's live stream and
 * optionally emails it. Returns null when the alert already exists (the
 * MATCH_FOUND unique index), so callers can count new alerts.
 */
export const notify = async (input: NotifyInput) => {
  let notification;
  try {
    notification = await Notification.create({
      recipient: input.recipient,
      type: input.type,
      title: input.title,
      message: input.message,
      link: input.link,
      sourceItem: input.sourceItem,
      matchedItem: input.matchedItem,
      claim: input.claim,
    });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) return null;
    throw error;
  }

  const recipientId = String(input.recipient);
  publishToUser(recipientId, 'notification', {
    _id: String(notification._id),
    type: notification.type,
    title: notification.title,
    message: notification.message,
    link: notification.link,
    createdAt: notification.createdAt,
  });

  // Email and push follow the recipient's alert settings.
  const user = await User.findById(input.recipient).select('name email emailAlerts pushAlerts');
  if (user) {
    if (input.email && wantsAlert(user, 'email', input.type)) {
      sendEmailInBackground({
        to: user.email,
        subject: input.title,
        text: `Hi ${user.name},\n\n${input.message}\n\nOpen: ${appUrl(input.link)}\n\nCampus Lost & Found`,
      });
    }
    if (wantsAlert(user, 'push', input.type)) {
      void sendPushToUser(recipientId, { title: input.title, body: input.message, link: input.link }).catch(
        (error: unknown) => console.error('Push failed:', (error as Error).message)
      );
    }
  }

  return notification;
};
