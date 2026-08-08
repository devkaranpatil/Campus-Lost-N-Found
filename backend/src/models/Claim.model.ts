/**
 * Defines the Mongoose schema and model for Claim.model.ts.
 *
 * File: backend/src/models/Claim.model.ts
 */

import mongoose, { Document, Model, Schema, Types } from 'mongoose';

export const CLAIM_STATUSES = [
  'PENDING',
  'ACCEPTED',
  'REJECTED',
  'WITHDRAWN',
] as const;

export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

export interface IClaim extends Document {
  item: Types.ObjectId;
  claimant: Types.ObjectId;
  status: ClaimStatus;
  studentName: string;
  contactNumber: string;
  rollNumber?: string;
  studyYear?: string;
  message?: string;
  decisionNote?: string;
  decidedBy?: Types.ObjectId;
  decidedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const claimSchema = new Schema<IClaim>(
  {
    item: {
      type: Schema.Types.ObjectId,
      ref: 'Item',
      required: true,
      index: true,
    },
    claimant: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: CLAIM_STATUSES,
      default: 'PENDING',
      index: true,
    },
    studentName: {
      type: String,
      required: [true, 'Your name is required'],
      trim: true,
      maxlength: [80, 'Name cannot exceed 80 characters'],
    },
    contactNumber: {
      type: String,
      required: [true, 'A contact number is required'],
      trim: true,
      maxlength: [40, 'Contact number cannot exceed 40 characters'],
    },
    rollNumber: {
      type: String,
      trim: true,
      maxlength: [40, 'Roll number cannot exceed 40 characters'],
    },
    studyYear: {
      type: String,
      trim: true,
      maxlength: [40, 'Study year cannot exceed 40 characters'],
    },
    message: {
      type: String,
      trim: true,
      maxlength: [500, 'Message cannot exceed 500 characters'],
    },
    decisionNote: {
      type: String,
      trim: true,
      maxlength: [300, 'Note cannot exceed 300 characters'],
    },
    decidedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    decidedAt: Date,
  },
  { timestamps: true }
);

// One item can have many claims, but a single user should only have
// one *active* (pending) claim on a given item at a time. Partial
// index so this only applies while status is PENDING - a user can
// re-claim after a rejection or withdrawal.
claimSchema.index(
  { item: 1, claimant: 1 },
  { unique: true, partialFilterExpression: { status: 'PENDING' } }
);

const Claim: Model<IClaim> = mongoose.model<IClaim>('Claim', claimSchema);

export default Claim;
