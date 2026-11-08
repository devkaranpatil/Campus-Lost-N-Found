import { NOTIFICATION_TYPES, type NotificationType } from '../models/Notification.model';
import type { IUser } from '../models/User.model';

export type AlertChannel = 'email' | 'push';

/** Alert types that are emailed by default (the rest are in-app and push only). */
export const EMAIL_BY_DEFAULT: ReadonlySet<NotificationType> = new Set([
  'MATCH_FOUND',
  'CLAIM_RECEIVED',
  'CLAIM_ACCEPTED',
  'CLAIM_REJECTED',
  'ITEM_AT_DESK',
  'REPORT_EXPIRING',
]);

const mapFor = (user: Pick<IUser, 'emailAlerts' | 'pushAlerts'>, channel: AlertChannel) =>
  channel === 'email' ? user.emailAlerts : user.pushAlerts;

/** Whether a user wants a given alert type on a channel. Missing setting = on. */
export const wantsAlert = (
  user: Pick<IUser, 'emailAlerts' | 'pushAlerts'>,
  channel: AlertChannel,
  type: NotificationType
) => mapFor(user, channel)?.get(type) !== false;

/** Full settings table for the account page. */
export const describePrefs = (user: Pick<IUser, 'emailAlerts' | 'pushAlerts'>) =>
  NOTIFICATION_TYPES.map((type) => ({
    type,
    emailAvailable: EMAIL_BY_DEFAULT.has(type),
    email: EMAIL_BY_DEFAULT.has(type) && wantsAlert(user, 'email', type),
    push: wantsAlert(user, 'push', type),
  }));

/** Reads `{ email: { TYPE: bool }, push: { TYPE: bool } }`, ignoring unknown keys. */
export const readPrefsUpdate = (body: Record<string, unknown>) => {
  const updates: Record<string, boolean> = {};
  for (const channel of ['email', 'push'] as const) {
    const section = body[channel];
    if (!section || typeof section !== 'object') continue;
    for (const [type, value] of Object.entries(section as Record<string, unknown>)) {
      if ((NOTIFICATION_TYPES as readonly string[]).includes(type) && typeof value === 'boolean') {
        updates[`${channel === 'email' ? 'emailAlerts' : 'pushAlerts'}.${type}`] = value;
      }
    }
  }
  return updates;
};
