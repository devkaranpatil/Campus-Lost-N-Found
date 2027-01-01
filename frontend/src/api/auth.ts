import { ApiError, check, isPasswordRight, separateClient, supabase } from './supabase';
import type { NotificationType } from '../types/notification';
import type { User, UserRole } from '../types/user';

interface ProfileRow {
  id: string;
  name: string;
  email: string;
  role: UserRole;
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
 * another app, so someone with an existing login joins Refound the first
 * time they sign in here.
 */
export const loadCampusUser = async (): Promise<User | null> => {
  const { data: auth } = await supabase.auth.getUser();
  const authUser = auth.user;
  if (!authUser) return null;

  const existing = check(await supabase.from('profiles').select('*').eq('id', authUser.id).maybeSingle()) as ProfileRow | null;
  if (existing) return toUser(existing);

  if (!authUser.email) throw new ApiError('That account shared no email address. Allow email access, or sign up with your email instead.');
  const name = String(authUser.user_metadata?.name || authUser.email?.split('@')[0] || 'Student').slice(0, 60);
  const created = await supabase.from('profiles').insert({ id: authUser.id, name: name.length >= 2 ? name : `${name} -`, email: authUser.email }).select('*').single();
  // The first sign-in can load the profile twice at once; the second one finds it already made.
  if (created.error?.code === '23505') return toUser(check(await supabase.from('profiles').select('*').eq('id', authUser.id).single()) as ProfileRow);
  return toUser(check(created) as ProfileRow);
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

/** Right password, but the address was never confirmed. */
export class UnconfirmedEmailError extends ApiError {}

export const loginRequest = async (payload: { email: string; password: string }): Promise<User> => {
  const { error } = await supabase.auth.signInWithPassword({ email: payload.email, password: payload.password });
  if (error) {
    if (/confirm/i.test(error.message)) throw new UnconfirmedEmailError('Please confirm your email first.');
    throw new ApiError('Invalid email or password');
  }
  const user = await loadCampusUser();
  if (!user) throw new ApiError('Could not load your campus profile');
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
  return 'Sent. If this address still needs confirming, the email arrives in a minute.';
};

export const forgotPasswordRequest = async (email: string): Promise<string> => {
  await supabase.auth.resetPasswordForEmail(email, { redirectTo: appUrl('/reset-password') });
  // Same answer either way, so this can't be used to find registered emails.
  return 'If an account exists for that email, a code is on its way';
};

const codeError = (error: { code?: string; message: string }) =>
  new ApiError(error.code === 'otp_expired' ? 'That code is wrong or has expired. Check it, or send a new one.' : error.message);

/** Emails a code that signs an existing account in. Sign-up asks for a name, so this never makes an account. */
export const sendSignInCodeRequest = async (email: string): Promise<string> => {
  const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: appUrl('/auth/callback') } });
  // An unknown address gets the same answer, so this can't be used to find registered emails.
  if (error && error.code !== 'otp_disabled') throw new ApiError(error.message);
  return 'If an account exists for that email, a new code is on its way.';
};

/** Confirms a new account, or signs in, with the code from the email. */
export const confirmEmailCodeRequest = async (email: string, code: string): Promise<User> => {
  const { error } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' });
  if (error) throw codeError(error);
  return getMeRequest();
};

/**
 * Sets a new password with the code from the email, and signs out every device.
 * A code works once, so the same reset goes on from there if the password is refused.
 */
export const startPasswordReset = (email: string) => {
  const once = separateClient();
  let codeAccepted = false;
  return async (payload: { code: string; password: string; confirmPassword: string }): Promise<void> => {
    if (payload.password !== payload.confirmPassword) throw new ApiError('Passwords do not match');
    if (payload.password.length < 8) throw new ApiError('Password must be at least 8 characters');
    if (!codeAccepted) {
      const { error } = await once.auth.verifyOtp({ email, token: payload.code, type: 'recovery' });
      if (error) throw codeError(error);
      codeAccepted = true;
    }
    const { error } = await once.auth.updateUser({ password: payload.password });
    if (error) throw new ApiError(error.message);
    await once.auth.signOut({ scope: 'global' });
  };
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
  push: boolean;
}

/** The alerts each role can get. */
const ALERT_TYPES: Record<UserRole, NotificationType[]> = {
  STUDENT: ['REQUEST_UPDATE', 'MESSAGE_RECEIVED', 'FINDER_RECEIPT'],
  GUARD: ['REQUEST_UPDATE'],
  ADMIN: ['REVIEW_NEEDED', 'MESSAGE_RECEIVED'],
  PRINCIPAL: ['REVIEW_NEEDED', 'MESSAGE_RECEIVED', 'OVERSIGHT'],
};

const currentUserId = async () => {
  const id = (await supabase.auth.getUser()).data.user?.id;
  if (!id) throw new ApiError('Sign in first');
  return id;
};

const describePrefs = (profile: Pick<ProfileRow, 'role' | 'push_alerts'>): AlertPreference[] =>
  ALERT_TYPES[profile.role].map((type) => ({
    type,
    push: profile.push_alerts?.[type] !== false,
  }));

export const updateProfileRequest = async (name: string): Promise<User> => {
  const trimmed = name.trim();
  if (trimmed.length < 2 || trimmed.length > 60) throw new ApiError('Name must be between 2 and 60 characters');
  const row = check(await supabase.from('profiles').update({ name: trimmed }).eq('id', await currentUserId()).select('*').single()) as ProfileRow;
  return toUser(row);
};

/** False for someone who has only used Google or Facebook. If it can't be checked, the password is asked for. */
export const hasPasswordRequest = async (): Promise<boolean> => {
  const { data, error } = await supabase.rpc('has_password');
  return error ? true : data === true;
};

/** Checks the current password if there is one, then sets the new one and signs out other devices. */
export const changePasswordRequest = async (payload: { currentPassword: string; password: string; confirmPassword: string }): Promise<User> => {
  if (payload.password !== payload.confirmPassword) throw new ApiError('Passwords do not match');
  if (payload.password.length < 8) throw new ApiError('Password must be at least 8 characters');
  if (await hasPasswordRequest()) {
    const email = (await supabase.auth.getUser()).data.user?.email ?? '';
    const recheck = await supabase.auth.signInWithPassword({ email, password: payload.currentPassword });
    if (recheck.error) throw new ApiError('Your current password is incorrect');
  }
  const { error } = await supabase.auth.updateUser({ password: payload.password });
  if (error) throw new ApiError(error.message);
  await supabase.auth.signOut({ scope: 'others' });
  return getMeRequest();
};

export const getAlertPreferencesRequest = async (): Promise<AlertPreference[]> => {
  const row = check(await supabase.from('profiles').select('role, push_alerts').eq('id', await currentUserId()).single());
  return describePrefs(row as ProfileRow);
};

export const updateAlertPreferencesRequest = async (push: Record<string, boolean>): Promise<AlertPreference[]> => {
  const id = await currentUserId();
  const current = check(await supabase.from('profiles').select('role, push_alerts').eq('id', id).single()) as ProfileRow;
  const next = { push_alerts: { ...current.push_alerts, ...push } };
  const row = check(await supabase.from('profiles').update(next).eq('id', id).select('role, push_alerts').single());
  return describePrefs(row as ProfileRow);
};

export const downloadMyDataRequest = async (): Promise<void> => {
  const data = check(await supabase.rpc('export_my_data'));
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'refound-my-data.json';
  link.click();
  URL.revokeObjectURL(link.href);
};

/**
 * Leaves Refound. The college keeps the records of requests and handovers;
 * the login itself is shared with another app, so it stays. `confirm` is the
 * password, or the word DELETE from someone who has none.
 */
export const deleteAccountRequest = async (confirm: string): Promise<void> => {
  const { data } = await supabase.auth.getUser();
  if (await hasPasswordRequest()) {
    if (!(await isPasswordRight(data.user?.email ?? '', confirm))) throw new ApiError('Enter your password to confirm');
  } else if (confirm.trim() !== 'DELETE') throw new ApiError('Type DELETE to confirm');
  // Photos from old reports, except those of items the college now holds.
  // The storage policy refuses those, so asking for all of them is safe.
  const photos = check(await supabase.from('item_images').select('storage_path, items!inner(reporter_id)').eq('items.reporter_id', data.user?.id ?? '')) as { storage_path: string }[];
  check(await supabase.rpc('leave_campus'));
  if (photos.length) await supabase.storage.from('campus-item-images').remove(photos.map((photo) => photo.storage_path));
  await supabase.auth.signOut();
};
