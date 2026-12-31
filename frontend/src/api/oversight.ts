import { ApiError, check, supabase } from './supabase';
import type { ItemCategory } from '../types/item';
import type { ItemTrace, LogCheck, LogEntry, RedFlag } from '../types/custody';
import type { UserRole } from '../types/user';

export const principalDecide = async (id: string, action: 'APPROVE' | 'REJECT' | 'SEND_BACK', itemId: string | null, reason: string) =>
  check(await supabase.rpc('principal_decide', { for_request: id, action, for_item: itemId, reason })) as string;
export const revokeApproval = async (id: string, reason: string) => { check(await supabase.rpc('revoke_approval', { for_request: id, reason })); };
export const decideDisposal = async (id: string, approve: boolean, reason: string) => {
  check(await supabase.rpc('decide_disposal', { for_disposal: id, approve, reason }));
};
export const restoreItem = async (itemId: string, reason: string) => { check(await supabase.rpc('restore_item', { for_item: itemId, reason })); };

export const setRole = async (userId: string, role: UserRole, reason: string) => {
  check(await supabase.rpc('set_user_role', { user_id: userId, new_role: role, reason }));
};
export const renameStaff = async (userId: string, name: string, reason: string) => {
  check(await supabase.rpc('rename_staff', { user_id: userId, new_name: name, reason }));
};
export const setHighValueCategories = async (categories: ItemCategory[], reason: string) => {
  check(await supabase.rpc('set_high_value_categories', { categories, reason }));
};

export const getRedFlags = async () => check(await supabase.rpc('red_flags')) as RedFlag[];
export const traceItem = async (tag: number) => check(await supabase.rpc('trace_item', { item_tag: tag })) as ItemTrace | null;

export const LOG_PAGE = 50;
export interface LogQuery { page: number; role?: string; targetId?: string; /** Also list who opened which case. */ withViews?: boolean }
export const getLog = async ({ page, role, targetId, withViews }: LogQuery) => {
  let query = supabase.from('audit_events').select('*', { count: 'exact' });
  if (!withViews) query = query.neq('action', 'CASE_OPENED');
  if (role) query = query.eq('actor_role', role);
  if (targetId) query = query.or(`target_id.eq.${targetId},actor_id.eq.${targetId}`);
  const from = (page - 1) * LOG_PAGE;
  const { data, error, count } = await query.order('id', { ascending: false }).range(from, from + LOG_PAGE - 1);
  if (error) throw new ApiError(error.message);
  return { entries: data as LogEntry[], total: count ?? 0 };
};
export const verifyLog = async () => check(await supabase.rpc('verify_log')) as LogCheck;

/** Every entry, oldest first. */
export const getWholeLog = async () => {
  const entries: LogEntry[] = [];
  for (;;) {
    const last = entries.at(-1)?.id ?? 0;
    const page = check(await supabase.from('audit_events').select('*').gt('id', last).order('id').limit(1000)) as LogEntry[];
    if (page.length === 0) return entries;
    entries.push(...page);
  }
};
