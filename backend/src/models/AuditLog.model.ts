import mongoose, { Document, Model, Schema, Types } from 'mongoose';

export const AUDIT_ACTIONS = [
  'ITEM_DELETED',
  'ITEM_STATUS_CHANGED',
  'ITEM_RETURNED',
  'ITEM_AT_DESK',
  'ITEM_DISPOSED',
  'CLAIM_ACCEPTED',
  'CLAIM_REJECTED',
  'HANDOVER_COMPLETED',
  'REPORT_RESOLVED',
  'REPORT_DISMISSED',
  'USER_ROLE_CHANGED',
  'USER_SUSPENDED',
  'USER_REINSTATED',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const AUDIT_TARGETS = ['ITEM', 'CLAIM', 'MODERATION_REPORT', 'USER'] as const;
export type AuditTarget = (typeof AUDIT_TARGETS)[number];

/** Append-only record of who changed what, for guard accountability. */
export interface IAuditLog extends Document {
  actor: Types.ObjectId;
  actorRole: string;
  action: AuditAction;
  targetType: AuditTarget;
  targetId: Types.ObjectId;
  summary: string;
  createdAt: Date;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    actor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    actorRole: { type: String, required: true },
    action: { type: String, enum: AUDIT_ACTIONS, required: true },
    targetType: { type: String, enum: AUDIT_TARGETS, required: true },
    targetId: { type: Schema.Types.ObjectId, required: true },
    summary: { type: String, required: true, trim: true, maxlength: 300 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

auditLogSchema.index({ createdAt: -1 });

const AuditLog: Model<IAuditLog> = mongoose.model<IAuditLog>('AuditLog', auditLogSchema);

export default AuditLog;
