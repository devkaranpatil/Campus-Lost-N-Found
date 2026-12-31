import { ApiError, check, supabase } from './supabase';

export interface SavedContact { roll_number: string; contact_number: string }

/** The student's own roll and contact number, to fill in new requests. Nobody else can read them. */
export const getSavedContact = async (): Promise<SavedContact> => {
  const row = check(await supabase.from('saved_contacts').select('roll_number, contact_number').maybeSingle()) as Partial<SavedContact> | null;
  return { roll_number: row?.roll_number ?? '', contact_number: row?.contact_number ?? '' };
};

export const saveContact = async (userId: string, contact: SavedContact): Promise<void> => {
  const roll = contact.roll_number.trim();
  const phone = contact.contact_number.trim();
  if (phone && phone.length < 5) throw new ApiError('The contact number is too short');
  check(await supabase.from('saved_contacts').upsert({ user_id: userId, roll_number: roll || null, contact_number: phone || null }).select('user_id'));
};

export const signOutOtherDevices = async (): Promise<void> => {
  const { error } = await supabase.auth.signOut({ scope: 'others' });
  if (error) throw new ApiError(error.message);
};

export const getAccountDates = async () => {
  const { data } = await supabase.auth.getUser();
  return { joined: data.user?.created_at, lastSignIn: data.user?.last_sign_in_at };
};
