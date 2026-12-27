import { ApiError, supabase } from './supabase';

/** Reports and claims from the old app. Read-only; the database decides who sees which. */
export interface OldClaim {
  id: string; student_name: string; status: string; message: string | null; decision_note: string | null; created_at: string;
  messages: { id: string; sender_name: string; body: string; created_at: string }[];
}
export interface OldReport {
  id: string; type: 'LOST' | 'FOUND'; title: string; description: string; category: string; location: string; item_date: string;
  status: string; reporter_name: string; created_at: string;
  item_images: { storage_path: string; position: number }[];
  claims: OldClaim[];
}
/** A claim on an item the college now holds. The item itself stays hidden until a request for it is approved. */
export type HeldClaim = OldClaim & { item_title: string };
export interface OldAction { id: number; actor_name: string; action: string; summary: string; created_at: string }

export const EARLIER_PAGE = 20;
const range = (page: number) => [(page - 1) * EARLIER_PAGE, page * EARLIER_PAGE - 1] as const;

export const getOldReports = async (page: number) => {
  const { data, error, count } = await supabase
    .from('items')
    .select(
      'id, type, title, description, category, location, item_date, status, reporter_name, created_at, item_images(storage_path, position), claims(id, student_name, status, message, decision_note, created_at, messages(id, sender_name, body, created_at))',
      { count: 'exact' }
    )
    .order('created_at', { ascending: false })
    .range(...range(page));
  if (error) throw new ApiError(error.message);
  return { reports: data as unknown as OldReport[], total: count ?? 0 };
};

export const getHeldClaims = async () => {
  const { data, error } = await supabase
    .from('claims')
    .select('id, item_title, student_name, status, message, decision_note, created_at, items(id), messages(id, sender_name, body, created_at)')
    .is('items', null)
    .order('created_at', { ascending: false });
  if (error) throw new ApiError(error.message);
  return data as unknown as HeldClaim[];
};

/** The old guard activity log. Admins and the principal only. */
export const getOldActions = async (page: number) => {
  const { data, error, count } = await supabase
    .from('audit_log').select('id, actor_name, action, summary, created_at', { count: 'exact' })
    .order('id', { ascending: false }).range(...range(page));
  if (error) throw new ApiError(error.message);
  return { actions: data as OldAction[], total: count ?? 0 };
};
