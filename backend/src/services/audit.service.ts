import type { Types } from 'mongoose';
import AuditLog, { type AuditAction, type AuditTarget } from '../models/AuditLog.model';
import type { IUser } from '../models/User.model';

/**
 * Records an action in the activity log. Logging must never break the
 * action itself, so failures are only reported to the console.
 */
export const recordAudit = async (
  actor: Pick<IUser, '_id' | 'role'>,
  action: AuditAction,
  targetType: AuditTarget,
  targetId: Types.ObjectId | string,
  summary: string
) => {
  try {
    await AuditLog.create({
      actor: actor._id,
      actorRole: actor.role,
      action,
      targetType,
      targetId,
      summary: summary.slice(0, 300),
    });
  } catch (error) {
    console.error('Could not write audit log:', (error as Error).message);
  }
};
