/**
 * Web Push is not wired up on the Supabase version yet: it needs a sender
 * (an Edge Function with VAPID keys, triggered on new alerts). Until then
 * the Account page reports push as not set up, and live alerts plus
 * desktop notifications (while CampusFind is open) still work.
 */
export type PushSupport = 'unsupported' | 'unconfigured' | 'available';

export const isPushEnabledHere = () => false;

export const getPushSupport = async (): Promise<PushSupport> =>
  'serviceWorker' in navigator && 'PushManager' in window ? 'unconfigured' : 'unsupported';

export const enablePush = async () => {
  throw new Error('Push notifications are not set up on the server yet');
};

export const disablePush = async () => undefined;
