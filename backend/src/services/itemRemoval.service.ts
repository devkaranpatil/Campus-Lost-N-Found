import type { Types } from 'mongoose';
import Claim from '../models/Claim.model';
import type { IItem } from '../models/Item.model';
import ModerationReport from '../models/ModerationReport.model';
import Notification from '../models/Notification.model';
import { deleteItemImage, itemImages } from './imageStorage.service';

/**
 * Deletes an item report and everything that only made sense while it existed:
 * - pending claims are closed (claim history is kept for the claimant),
 * - alerts pointing at it are removed,
 * - pending moderation reports on it are resolved as "post removed",
 * - its stored images are deleted.
 * Message threads are kept with their claims.
 */
export const removeItem = async (
  item: IItem,
  actorId: Types.ObjectId,
  reason: string
) => {
  const now = new Date();

  await item.deleteOne();
  await Promise.all([
    Claim.updateMany(
      { item: item._id, status: 'PENDING' },
      { $set: { status: 'REJECTED', decidedAt: now, decisionNote: reason } }
    ),
    Notification.deleteMany({
      $or: [{ sourceItem: item._id }, { matchedItem: item._id }],
    }),
    ModerationReport.updateMany(
      { item: item._id, status: 'PENDING' },
      {
        $set: {
          status: 'RESOLVED',
          resolvedBy: actorId,
          resolvedAt: now,
          resolutionNote: reason,
          itemDeleted: true,
        },
      }
    ),
    ...itemImages(item).map((image) => deleteItemImage(image.publicId)),
  ]);
};
