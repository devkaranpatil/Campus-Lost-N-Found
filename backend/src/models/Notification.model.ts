import mongoose, { Document, Model, Schema, Types } from 'mongoose';

export const NOTIFICATION_TYPES = [
  'MATCH_FOUND',
  'CLAIM_RECEIVED',
  'CLAIM_ACCEPTED',
  'CLAIM_REJECTED',
  'MESSAGE_RECEIVED',
  'ITEM_AT_DESK',
  'ITEM_RETURNED',
  'REPORT_EXPIRING',
  'REPORT_ARCHIVED',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface INotification extends Document {
  recipient: Types.ObjectId;
  type: NotificationType;
  title: string;
  message: string;
  /** In-app path the alert opens, e.g. /claims. Missing on older alerts. */
  link?: string;
  /** The report the alert is about (for matches: the found report). */
  sourceItem: Types.ObjectId;
  /** Only for MATCH_FOUND: the recipient's lost report. */
  matchedItem?: Types.ObjectId;
  claim?: Types.ObjectId;
  readAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    recipient: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    message: { type: String, required: true, trim: true, maxlength: 500 },
    link: { type: String, trim: true, maxlength: 200 },
    sourceItem: { type: Schema.Types.ObjectId, ref: 'Item', required: true },
    matchedItem: { type: Schema.Types.ObjectId, ref: 'Item' },
    claim: { type: Schema.Types.ObjectId, ref: 'Claim' },
    readAt: Date,
  },
  { timestamps: true }
);

notificationSchema.index({ recipient: 1, createdAt: -1 });
// One alert per lost/found pair; other alert types may repeat per item.
notificationSchema.index(
  { recipient: 1, sourceItem: 1, matchedItem: 1 },
  { unique: true, partialFilterExpression: { type: 'MATCH_FOUND' } }
);

const Notification: Model<INotification> = mongoose.model<INotification>(
  'Notification',
  notificationSchema
);

export default Notification;
