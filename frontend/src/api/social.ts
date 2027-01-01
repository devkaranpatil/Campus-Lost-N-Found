import { ApiError, authSettings, supabase } from './supabase';

export type SocialProvider = 'google' | 'facebook';
/** The buttons shown. Facebook works, but stays out until Meta approves the app for the public; add it back here. */
export const SOCIAL_PROVIDERS: { id: SocialProvider; label: string }[] = [
  { id: 'google', label: 'Google' },
];

interface Place { pathname: string; search?: string }
const RETURN_KEY = 'refound.return-to';

/**
 * Leaves for the provider's own sign-in page. It comes back to /auth/callback.
 * One that is switched off in Supabase would open a page of raw error text, so that is said here instead.
 */
export const signInWithProvider = async (provider: SocialProvider, from?: Place): Promise<void> => {
  const settings = await authSettings().catch(() => null);
  if (settings?.external?.[provider] === false) {
    const label = SOCIAL_PROVIDERS.find(({ id }) => id === provider)?.label;
    throw new ApiError(`${label} sign-in isn't ready yet. Please use your email for now.`);
  }
  try { sessionStorage.setItem(RETURN_KEY, JSON.stringify(from ?? null)); } catch { /* Storage is off: they land on their home page. */ }
  const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: `${window.location.origin}/auth/callback` } });
  if (error) throw new ApiError(error.message);
};

/** The page the person wanted before they left to sign in. */
export const returnPlace = (): Place | undefined => {
  try { return (JSON.parse(sessionStorage.getItem(RETURN_KEY) ?? 'null') as Place | null) ?? undefined; } catch { return undefined; }
};
