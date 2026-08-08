/**
 * Defines the Mongoose schema and model for ModerationReport.model.ts.
 *
 * File: backend/src/models/ModerationReport.model.ts
 */

import mongoose, { Document, Model, Schema, Types } from 'mongoose';

export const REPORT_REASONS = [
  'SPAM',
  'INAPPROPRIATE',
  'FAKE_POST',
  'WRONG_INFORMATION',
  'OTHER',
] as const;

export const MODERATION_STATUSES = ['PENDING', 'RESOLVED', 'DISMISSED'] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];
export type ModerationStatus = (typeof MODERATION_STATUSES)[number];

export interface IModerationReport extends Document {
  item: Types.ObjectId;
  reportedBy: Types.ObjectId;
  reason: ReportReason;
  details?: string;
  status: ModerationStatus;
  resolvedBy?: Types.ObjectId;
  resolvedAt?: Date;
  resolutionNote?: string;
  itemDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const moderationReportSchema = new Schema<IModerationReport>(
  {
    item: {
      type: Schema.Types.ObjectId,
      ref: 'Item',
      required: true,
      index: true,
    },
    reportedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    reason: {
      type: String,
      enum: REPORT_REASONS,
      required: [true, 'A reason is required'],
    },
    details: {
      type: String,
      trim: true,
      maxlength: [500, 'Details cannot exceed 500 characters'],
    },
    status: {
      type: String,
      enum: MODERATION_STATUSES,
      default: 'PENDING',
      index: true,
    },
    resolvedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    resolvedAt: Date,
    resolutionNote: {
      type: String,
      trim: true,
      maxlength: [300, 'Note cannot exceed 300 characters'],
    },
    itemDeleted: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

// One user shouldn't stack up duplicate pending reports on the same item.
moderationReportSchema.index(
  { item: 1, reportedBy: 1 },
  { unique: true, partialFilterExpression: { status: 'PENDING' } }
);

const ModerationReport: Model<IModerationReport> =
  mongoose.model<IModerationReport>('ModerationReport', moderationReportSchema);

export default ModerationReport;
