import { check, supabase } from './supabase';
import { matchWaitingItems } from './desk';
import type { Case, Disposal, Insights, PeoplePage, QueueEntry, StockCount, StockLine } from '../types/custody';

export const getReviewQueue = async (closed = false, search = '') => check(await supabase.rpc('review_queue', { show_closed: closed, search })) as QueueEntry[];
/** Opening a case is logged under the reader's name, so call it only when someone opens one. */
export const openCase = async (id: string) => check(await supabase.rpc('open_case', { for_request: id })) as Case;

export const adminDecide = async (id: string, action: 'APPROVE' | 'REJECT' | 'ESCALATE', itemId: string | null, reason: string) =>
  check(await supabase.rpc('admin_decide', { for_request: id, action, for_item: itemId, reason })) as string;
export const addNote = async (id: string, body: string) => { check(await supabase.rpc('add_note', { for_request: id, body })); };
export const linkItem = async (id: string, itemId: string, reason: string) => {
  check(await supabase.rpc('link_item', { for_request: id, for_item: itemId, reason }));
};
export const ruleOutItem = async (id: string, itemId: string, reason: string) => {
  check(await supabase.rpc('rule_out_item', { for_request: id, for_item: itemId, reason }));
};
export const reissueCode = async (id: string, reason: string) => { check(await supabase.rpc('reissue_code', { for_request: id, reason })); };

export const decideCorrection = async (id: string, approve: boolean, reason: string) => {
  check(await supabase.rpc('decide_correction', { correction: id, approve, reason }));
  // The corrected text has to be matched again.
  if (approve) void matchWaitingItems();
};

export const getOpenCount = async () =>
  check(await supabase.from('stock_counts').select('id, started_at, finished_at').is('finished_at', null).maybeSingle()) as StockCount | null;
export const getPastCounts = async () =>
  check(await supabase.from('stock_counts').select('id, started_at, finished_at').not('finished_at', 'is', null).order('started_at', { ascending: false }).limit(5)) as StockCount[];
export const getCountLines = async (countId: string) => {
  const lines: StockLine[] = [];
  // The API returns at most 1000 rows at a time.
  for (let from = 0; ; from += 1000) {
    const page = check(await supabase.from('stock_count_lines').select('item_id, present, item:desk_items(tag, title, category, state)')
      .eq('count_id', countId).order('item_id').range(from, from + 999)) as unknown as StockLine[];
    lines.push(...page);
    if (page.length < 1000) return lines.sort((a, b) => a.item.tag - b.item.tag);
  }
};
export const startCount = async () => check(await supabase.rpc('start_stock_count')) as string;
export const markCounted = async (countId: string, itemId: string, present: boolean) => {
  check(await supabase.rpc('mark_counted', { for_count: countId, for_item: itemId, is_present: present }));
};
export const finishCount = async (countId: string) => check(await supabase.rpc('finish_stock_count', { for_count: countId })) as { missing: number };

export const getDisposals = async () =>
  check(await supabase.from('disposals')
    .select('*, item:desk_items(tag, title, category, location, received_at), proposer:profiles!disposals_proposed_by_fkey(name)')
    .order('approved', { ascending: true, nullsFirst: true }).order('proposed_at', { ascending: false }).limit(100)) as unknown as Disposal[];
export const proposeDisposal = async (itemId: string, outcome: Disposal['outcome'], recipient: string, reason: string) => {
  check(await supabase.rpc('propose_disposal', { for_item: itemId, outcome, recipient, reason }));
};

export const getPeople = async (query: { search: string; role: string | null; suspendedOnly: boolean; page: number }) =>
  check(await supabase.rpc('list_users', {
    search: query.search || null, role_filter: query.role, suspended_only: query.suspendedOnly, page: query.page,
  })) as PeoplePage;
export const getPersonHistory = async (userId: string) =>
  (check(await supabase.rpc('user_history', { user_id: userId })) as { requests: Pick<QueueEntry, 'id' | 'title' | 'state'>[] }).requests;
export const setSuspended = async (userId: string, suspend: boolean, reason: string) => {
  check(await supabase.rpc('set_user_suspension', { user_id: userId, suspend, reason }));
};

export const getInsights = async () => check(await supabase.rpc('custody_insights', { weeks: 8 })) as Insights;
