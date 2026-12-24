import { ApiError, check, supabase } from './supabase';
import type { User } from '../types/user';

interface ProfileRow {
  id: string;
  name: string;
  email: string;
  role: import('../types/user').UserRole;
  suspended_at: string | null;
  suspended_reason: string | null;
  email_alerts: Record<string, boolean>;
  push_alerts: Record<string, boolean>;
}

const appUrl = (path: string) => `${window.location.origin}${path}`;

const toUser = (profile: ProfileRow): User => ({
  id: profile.id,
  name: profile.name,
  email: profile.email,
  role: profile.role,
  // Supabase only lets confirmed addresses sign in.
  emailVerified: true,
  suspended: Boolean(profile.suspended_at),
  suspendedReason: profile.suspended_reason ?? undefined,
});

/**
 * The campus profile of the signed-in Supabase user. Auth is shared with
 * another app, so someone with an existing login joins CampusFind the first
 * time they sign in here.
 */
export const loadCampusUser = async (): Promise<User | null> => {
  const { data: auth } = await supabase.auth.getUser();
  const authUser = auth.user;
  if (!authUser) return null;

  const existing = check(await supabase.from('profiles').select('*').eq('id', authUser.id).maybeSingle()) as ProfileRow | null;
  if (existing) return toUser(existing);

  const name = String(authUser.user_metadata?.name || authUser.email?.split('@')[0] || 'Student').slice(0, 60);
  const created = check(
    await supabase.from('profiles').insert({ id: authUser.id, name: name.length >= 2 ? name : `${name} -`, email: authUser.email }).select('*').single()
  ) as ProfileRow;
  return toUser(created);
};

/** Creates the account; Supabase emails a confirmation link before the first sign-in. */
export const registerRequest = async (payload: {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
}): Promise<void> => {
  if (payload.password !== payload.confirmPassword) throw new ApiError('Passwords do not match');
  if (payload.password.length < 8) throw new ApiError('Password must be at least 8 characters');
  const { data, error } = await supabase.auth.signUp({
    email: payload.email,
    password: payload.password,
    options: { data: { app: 'campus', name: payload.name.trim() }, emailRedirectTo: appUrl('/verify-email') },
  });
  if (error) throw new ApiError(error.message);
  // Supabase hides "already registered" behind an empty identities list.
  if (data.user && data.user.identities?.length === 0) {
    throw new ApiError('An account with this email already exists - sign in instead');
  }
};

export const loginRequest = async (payload: { email: string; password: string; guardLogin?: boolean }): Promise<User> => {
  const { error } = await supabase.auth.signInWithPassword({ email: payload.email, password: payload.password });
  if (error) {
    throw new ApiError(/confirm/i.test(error.message) ? 'Please confirm your email first - check your inbox for the link' : 'Invalid email or password');
  }
  const user = await loadCampusUser();
  if (!user) throw new ApiError('Could not load your campus profile');
  if (payload.guardLogin && user.role !== 'GUARD') {
    await supabase.auth.signOut();
    throw new ApiError('This account is not authorised for guard access');
  }
  return user;
};

export const logoutRequest = async (): Promise<void> => {
  await supabase.auth.signOut();
};

export const getMeRequest = async (): Promise<User> => {
  const user = await loadCampusUser();
  if (!user) throw new ApiError('Not signed in');
  return user;
};

/** Called on the page the confirmation link opens; supabase-js has already read the link's session. */
export const verifyEmailRequest = async (): Promise<User> => {
  const user = await loadCampusUser();
  if (!user) throw new ApiError('This verification link is invalid or has expired');
  return user;
};

export const resendVerificationRequest = async (email?: string): Promise<string> => {
  const target = email ?? (await supabase.auth.getUser()).data.user?.email;
  if (!target) throw new ApiError('Enter your email address');
  const { error } = await supabase.auth.resend({ type: 'signup', email: target, options: { emailRedirectTo: appUrl('/verify-email') } });
  if (error) throw new ApiError(error.message);
  return 'Verification email sent';
};

export const forgotPasswordRequest = async (email: string): Promise<string> => {
  await supabase.auth.resetPasswordForEmail(email, { redirectTo: appUrl('/reset-password') });
  // Same answer either way, so this can't be used to find registered emails.
  return 'If an account exists for that email, a reset link is on its way';
};

/** On the reset page the emailed link has already signed the user in for recovery. */
export const resetPasswordRequest = async (payload: { password: string; confirmPassword: string }): Promise<string> => {
  if (payload.password !== payload.confirmPassword) throw new ApiError('Passwords do not match');
  if (payload.password.length < 8) throw new ApiError('Password must be at least 8 characters');
  const { error } = await supabase.auth.updateUser({ password: payload.password });
  if (error) throw new ApiError(/session/i.test(error.message) ? 'This reset link is invalid or has expired' : error.message);
  await supabase.auth.signOut({ scope: 'global' });
  return 'Password updated - please sign in with your new password';
};

export interface AlertPreference {
  type: string;
  emailAvailable: boolean;
  email: boolean;
  push: boolean;
}

const ALERT_TYPES = ['MATCH_FOUND', 'CLAIM_RECEIVED', 'CLAIM_ACCEPTED', 'CLAIM_REJECTED', 'MESSAGE_RECEIVED', 'ITEM_AT_DESK', 'ITEM_RETURNED', 'REPORT_EXPIRING', 'REPORT_ARCHIVED'];
const EMAIL_BY_DEFAULT = new Set(['MATCH_FOUND', 'CLAIM_RECEIVED', 'CLAIM_ACCEPTED', 'CLAIM_REJECTED', 'ITEM_AT_DESK', 'REPORT_EXPIRING']);

const currentUserId = async () => {
  const id = (await supabase.auth.getUser()).data.user?.id;
  if (!id) throw new ApiError('Sign in first');
  return id;
};

const describePrefs = (profile: Pick<ProfileRow, 'email_alerts' | 'push_alerts'>): AlertPreference[] =>
  ALERT_TYPES.map((type) => ({
    type,
    emailAvailable: EMAIL_BY_DEFAULT.has(type),
    email: EMAIL_BY_DEFAULT.has(type) && profile.email_alerts?.[type] !== false,
    push: profile.push_alerts?.[type] !== false,
  }));

export const updateProfileRequest = async (name: string): Promise<User> => {
  const trimmed = name.trim();
  if (trimmed.length < 2 || trimmed.length > 60) throw new ApiError('Name must be between 2 and 60 characters');
  const row = check(await supabase.from('profiles').update({ name: trimmed }).eq('id', await currentUserId()).select('*').single()) as ProfileRow;
  return toUser(row);
};

/** Checks the current password, then sets the new one and signs out other devices. */
export const changePasswordRequest = async (payload: { currentPassword: string; password: string; confirmPassword: string }): Promise<User> => {
  if (payload.password !== payload.confirmPassword) throw new ApiError('Passwords do not match');
  if (payload.password.length < 8) throw new ApiError('Password must be at least 8 characters');
  const email = (await supabase.auth.getUser()).data.user?.email ?? '';
  const recheck = await supabase.auth.signInWithPassword({ email, password: payload.currentPassword });
  if (recheck.error) throw new ApiError('Your current password is incorrect');
  const { error } = await supabase.auth.updateUser({ password: payload.password });
  if (error) throw new ApiError(error.message);
  await supabase.auth.signOut({ scope: 'others' });
  return getMeRequest();
};

export const getAlertPreferencesRequest = async (): Promise<AlertPreference[]> => {
  const row = check(await supabase.from('profiles').select('email_alerts, push_alerts').eq('id', await currentUserId()).single());
  return describePrefs(row as ProfileRow);
};

export const updateAlertPreferencesRequest = async (changes: {
  email?: Record<string, boolean>;
  push?: Record<string, boolean>;
}): Promise<AlertPreference[]> => {
  const id = await currentUserId();
  const current = check(await supabase.from('profiles').select('email_alerts, push_alerts').eq('id', id).single()) as ProfileRow;
  const next = {
    email_alerts: { ...current.email_alerts, ...changes.email },
    push_alerts: { ...current.push_alerts, ...changes.push },
  };
  const row = check(await supabase.from('profiles').update(next).eq('id', id).select('email_alerts, push_alerts').single());
  return describePrefs(row as ProfileRow);
};

export const downloadMyDataRequest = async (): Promise<void> => {
  const data = check(await supabase.rpc('export_my_data'));
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'campusfind-my-data.json';
  link.click();
  URL.revokeObjectURL(link.href);
};

/**
 * Leaves CampusFind: removes the campus profile, reports, claims and photos.
 * The login itself is shared with another app, so it is kept.
 */
export const deleteAccountRequest = async (password: string): Promise<void> => {
  const { data } = await supabase.auth.getUser();
  const recheck = await supabase.auth.signInWithPassword({ email: data.user?.email ?? '', password });
  if (recheck.error) throw new ApiError('Enter your password to confirm');
  const folder = data.user!.id;
  const { data: files } = await supabase.storage.from('campus-item-images').list(folder, { limit: 1000 });
  for (const entry of files ?? []) {
    const { data: inner } = await supabase.storage.from('campus-item-images').list(`${folder}/${entry.name}`, { limit: 100 });
    const paths = (inner ?? []).map((file) => `${folder}/${entry.name}/${file.name}`);
    if (paths.length) await supabase.storage.from('campus-item-images').remove(paths);
  }
  check(await supabase.rpc('leave_campus'));
  await supabase.auth.signOut();
};
