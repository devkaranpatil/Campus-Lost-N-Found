import type { Types } from 'mongoose';
import AuthToken from '../models/AuthToken.model';
import Claim from '../models/Claim.model';
import Item from '../models/Item.model';
import Message from '../models/Message.model';
import Notification from '../models/Notification.model';
import PushSubscription from '../models/PushSubscription.model';
import User, { type IUser } from '../models/User.model';
import { AppError } from '../utils/AppError';
import { removeItem } from './itemRemoval.service';

const DELETED_NAME = 'Deleted account';

/** Everything stored about a user, for the "download my data" button. */
export const exportAccountData = async (user: IUser) => {
  const [items, claims, messages, notifications] = await Promise.all([
    Item.find({ reporter: user._id }).lean(),
    Claim.find({ claimant: user._id }).populate('item', 'title type').lean(),
    Message.find({ sender: user._id }).lean(),
    Notification.find({ recipient: user._id }).lean(),
  ]);
  return {
    exportedAt: new Date().toISOString(),
    account: {
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
      emailVerified: user.emailVerified !== false,
      createdAt: user.createdAt,
    },
    reports: items,
    claims,
    messagesSent: messages,
    notifications,
  };
};

/**
 * Deletes an account and personal data tied to it:
 * - the user's own reports (with their claims/alerts, as on normal delete),
 * - pending claims are withdrawn; all their claims are anonymised, and
 *   items they received keep a record of the return without their details,
 * - messages they sent, their alerts, tokens and push subscriptions.
 * The last guard account cannot delete itself.
 */
export const deleteAccount = async (user: IUser) => {
  if (user.role === 'ADMIN' && (await User.countDocuments({ role: 'ADMIN' })) <= 1) {
    throw new AppError(400, 'You are the only guard account - promote someone else first');
  }
  const userId = user._id as Types.ObjectId;

  const items = await Item.find({ reporter: userId });
  for (const item of items) {
    await removeItem(item, userId, 'Reporter deleted their account.');
  }

  const now = new Date();
  await Claim.updateMany({ claimant: userId, status: 'PENDING' }, { $set: { status: 'WITHDRAWN', decidedAt: now } });
  const accepted = await Claim.find({ claimant: userId, status: 'ACCEPTED' }).select('item');
  const receivedItemIds = accepted.map((claim) => claim.item);
  await Claim.updateMany(
    { claimant: userId },
    {
      $set: { studentName: DELETED_NAME, contactNumber: '-' },
      $unset: { rollNumber: 1, studyYear: 1, message: 1, verificationAnswer: 1, pickupCode: 1 },
    }
  );
  await Item.updateMany(
    { _id: { $in: receivedItemIds }, 'claimedBy.studentName': { $exists: true } },
    { $set: { 'claimedBy.studentName': DELETED_NAME, 'claimedBy.contactNumber': '-' }, $unset: { 'claimedBy.rollNumber': 1, 'claimedBy.studyYear': 1 } }
  );
  await Item.updateMany(
    { _id: { $in: receivedItemIds }, 'returnedTo.name': { $exists: true } },
    { $set: { 'returnedTo.name': DELETED_NAME }, $unset: { 'returnedTo.email': 1, 'returnedTo.phone': 1, 'returnedTo.studentId': 1 } }
  );

  await Promise.all([
    Message.deleteMany({ sender: userId }),
    Notification.deleteMany({ recipient: userId }),
    AuthToken.deleteMany({ user: userId }),
    PushSubscription.deleteMany({ user: userId }),
  ]);
  await User.deleteOne({ _id: userId });
};
