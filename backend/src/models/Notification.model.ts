/**
 * Defines the Mongoose schema and model for Notification.model.ts.
 *
 * File: backend/src/models/Notification.model.ts
 */

import mongoose, { Document, Model, Schema, Types } from 'mongoose';

export const NOTIFICATION_TYPES = ['MATCH_FOUND'] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface INotification extends Document {
  recipient: Types.ObjectId;
  type: NotificationType;
  title: string;
  message: string;
  sourceItem: Types.ObjectId;
  matchedItem: Types.ObjectId;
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
    sourceItem: { type: Schema.Types.ObjectId, ref: 'Item', required: true },
    matchedItem: { type: Schema.Types.ObjectId, ref: 'Item', required: true },
    readAt: Date,
  },
  { timestamps: true }
);

notificationSchema.index({ recipient: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, sourceItem: 1, matchedItem: 1 }, { unique: true });

const Notification: Model<INotification> = mongoose.model<INotification>(
  'Notification',
  notificationSchema
);

export default Notification;
