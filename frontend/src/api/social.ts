import { ApiError, authSettings, supabase } from './supabase';

export type SocialProvider = 'google' | 'facebook' | 'apple';
export const SOCIAL_PROVIDERS: { id: SocialProvider; label: string }[] = [
  { id: 'google', label: 'Google' },
  { id: 'facebook', label: 'Facebook' },
  { id: 'apple', label: 'Apple' },
];

interface Place { pathname: string; search?: string }
const RETURN_KEY = 'refound.return-to';

/** Which of these are switched on in Supabase, so no button leads to an error. */
export const getSocialProviders = async () => {
  const { external } = await authSettings();
  return SOCIAL_PROVIDERS.filter(({ id }) => external?.[id] === true);
};

/** Leaves for the provider's own sign-in page. It comes back to /auth/callback. */
export const signInWithProvider = async (provider: SocialProvider, from?: Place): Promise<void> => {
  try { sessionStorage.setItem(RETURN_KEY, JSON.stringify(from ?? null)); } catch { /* Storage is off: they land on their home page. */ }
  const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: `${window.location.origin}/auth/callback` } });
  if (error) throw new ApiError(error.message);
};

/** The page the person wanted before they left to sign in. */
export const returnPlace = (): Place | undefined => {
  try { return (JSON.parse(sessionStorage.getItem(RETURN_KEY) ?? 'null') as Place | null) ?? undefined; } catch { return undefined; }
};
