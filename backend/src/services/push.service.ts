import webpush from 'web-push';
import type { Types } from 'mongoose';
import PushSubscription from '../models/PushSubscription.model';

/**
 * Web Push (alerts that reach a phone or desktop even when CampusFind is
 * closed). Needs VAPID keys: run `npm run vapid` once and copy the output
 * into backend/.env. Without keys, push is simply switched off.
 */
export const getVapidPublicKey = () => process.env.VAPID_PUBLIC_KEY || null;

const pushConfigured = () => Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);

let vapidSet = false;
const ensureVapid = () => {
  if (vapidSet) return;
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || 'mailto:security@campus.local',
    process.env.VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!
  );
  vapidSet = true;
};

export interface PushPayload {
  title: string;
  body: string;
  link: string;
}

/** Sends to every registered browser of a user; drops subscriptions the browser revoked. */
export const sendPushToUser = async (userId: Types.ObjectId | string, payload: PushPayload) => {
  if (!pushConfigured()) return 0;
  ensureVapid();

  const subscriptions = await PushSubscription.find({ user: userId });
  let delivered = 0;
  await Promise.all(
    subscriptions.map(async (subscription) => {
      try {
        await webpush.sendNotification(
          { endpoint: subscription.endpoint, keys: subscription.keys },
          JSON.stringify(payload),
          { TTL: 60 * 60 * 24 }
        );
        delivered += 1;
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await subscription.deleteOne();
        else console.error('Push delivery failed:', (error as Error).message);
      }
    })
  );
  return delivered;
};
