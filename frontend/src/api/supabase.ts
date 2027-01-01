import { createClient, type PostgrestError } from '@supabase/supabase-js';
import type { Notification } from '../types/notification';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;

/** All campus data lives in the `campus` schema; auth is Supabase Auth. */
export const supabase = createClient(url, key, {
  db: { schema: 'campus' },
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

/** What is switched on in Supabase Auth. Public, and holds no secrets. */
export const authSettings = async (): Promise<{ external?: Record<string, boolean> }> => {
  const response = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } });
  if (!response.ok) throw new ApiError('Could not read the sign-in settings');
  return response.json();
};

/** A sign-in of its own, which the app never notices and the browser doesn't keep. */
export const separateClient = () =>
  createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'campus-password-check' } });

/**
 * Checks a password without touching the app's own session. Signing in on the
 * shared client would tell the app someone signed in, and it would then create a
 * profile again for a student who is just leaving.
 */
export const isPasswordRight = async (email: string, password: string): Promise<boolean> => {
  const once = separateClient();
  const { error } = await once.auth.signInWithPassword({ email, password });
  if (error) return false;
  await once.auth.signOut({ scope: 'local' });
  return true;
};

/** Errors carry the database's own message (e.g. "This case was already decided"). */
export class ApiError extends Error {}

export const check = <T>(result: { data: T; error: PostgrestError | { message: string } | null }): T => {
  if (result.error) throw new ApiError(result.error.message);
  return result.data;
};

/** Calls an Edge Function. Its own error message is used when it sent one. */
export const invokeFunction = async <T>(name: string, body: object, fallback: string): Promise<T> => {
  const { data, error } = await supabase.functions.invoke<T>(name, { body });
  if (!error && data) return data;
  const response = (error as { context?: unknown } | null)?.context;
  const sent = response instanceof Response ? await response.json().catch(() => null) : null;
  throw new ApiError(typeof sent?.error === 'string' ? sent.error : fallback);
};

export interface NotificationRow {
  id: string;
  type: Notification['type'];
  title: string;
  message: string;
  link: string;
  read_at: string | null;
  created_at: string;
}

export const toNotification = (row: NotificationRow): Notification => ({
  _id: row.id,
  type: row.type,
  title: row.title,
  message: row.message,
  link: row.link,
  readAt: row.read_at ?? undefined,
  createdAt: row.created_at,
});
