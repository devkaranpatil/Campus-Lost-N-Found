import api from '../api/axios';

const ENABLED_KEY = 'clf_push_enabled';

export type PushSupport = 'unsupported' | 'unconfigured' | 'available';

const readFlag = () => {
  try {
    return localStorage.getItem(ENABLED_KEY) === '1';
  } catch {
    return false;
  }
};

const writeFlag = (enabled: boolean) => {
  try {
    if (enabled) localStorage.setItem(ENABLED_KEY, '1');
    else localStorage.removeItem(ENABLED_KEY);
  } catch {
    // Storage blocked: the setting just won't be remembered.
  }
};

/** True when this browser has a push subscription registered with us. */
export const isPushEnabledHere = () => readFlag();

const urlBase64ToUint8Array = (value: string) => {
  const padding = '='.repeat((4 - (value.length % 4)) % 4);
  const raw = atob((value + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
};

const browserSupportsPush = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/**
 * The service worker shows push alerts. Production builds register it on
 * load; in development it is registered here, with ?dev=1 so it skips
 * caching and never fights the dev server.
 */
const getRegistration = async () => {
  const existing = await navigator.serviceWorker.getRegistration();
  if (existing) return existing;
  return navigator.serviceWorker.register(import.meta.env.PROD ? '/sw.js' : '/sw.js?dev=1');
};

export const getPushSupport = async (): Promise<PushSupport> => {
  if (!browserSupportsPush()) return 'unsupported';
  try {
    const { data } = await api.get<{ publicKey: string | null }>('/notifications/push/key');
    return data.publicKey ? 'available' : 'unconfigured';
  } catch {
    return 'unconfigured';
  }
};

/** Asks permission, subscribes this browser and registers it with the API. */
export const enablePush = async () => {
  const { data } = await api.get<{ publicKey: string | null }>('/notifications/push/key');
  if (!data.publicKey) throw new Error('Push notifications are not set up on the server');
  if ((await Notification.requestPermission()) !== 'granted') {
    throw new Error('Notifications are blocked for this site in your browser settings');
  }
  const registration = await getRegistration();
  await navigator.serviceWorker.ready;
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(data.publicKey),
    }));
  await api.post('/notifications/push/subscribe', subscription.toJSON());
  writeFlag(true);
};

export const disablePush = async () => {
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (subscription) {
    await api.post('/notifications/push/unsubscribe', { endpoint: subscription.endpoint }).catch(() => undefined);
    await subscription.unsubscribe();
  }
  writeFlag(false);
};
