import { check, supabase } from './supabase';
import type { Analytics, AuditPage, ManagedUser, PickupLookup, UserHistory } from '../types/admin';
import type { DisposalOutcome } from '../types/item';
import { getItemRequest } from './items';

export const lookupPickupRequest = async (code: string): Promise<PickupLookup> => {
  const data = check(await supabase.rpc('lookup_pickup', { pickup_code: code })) as {
    claim_id: string;
    student_name: string;
    roll_number: string | null;
    contact_number: string;
    verification_answer: string | null;
    claimant_email: string | null;
    item: { id: string; title: string; category: string; location: string; custody: 'WITH_REPORTER' | 'AT_DESK'; verification_question: string | null; verification_secret: string | null };
  };
  return {
    _id: data.claim_id,
    status: 'ACCEPTED',
    studentName: data.student_name,
    rollNumber: data.roll_number ?? undefined,
    contactNumber: data.contact_number,
    verificationAnswer: data.verification_answer ?? undefined,
    createdAt: '',
    updatedAt: '',
    claimant: { _id: '', name: data.student_name, email: data.claimant_email ?? '' },
    item: {
      _id: data.item.id,
      title: data.item.title,
      type: 'FOUND',
      category: data.item.category as PickupLookup['item'] extends infer T ? T extends { category: infer C } ? C : never : never,
      location: data.item.location,
      status: 'CLAIMED',
      custody: data.item.custody,
      images: [],
      verificationQuestion: data.item.verification_question ?? undefined,
      verificationSecret: data.item.verification_secret ?? undefined,
    },
  };
};

export const completePickupRequest = async (code: string) => {
  const result = check(await supabase.rpc('complete_pickup', { pickup_code: code })) as { item_id: string };
  return getItemRequest(result.item_id);
};

export const markAtDeskRequest = async (itemId: string) => {
  check(await supabase.rpc('mark_at_desk', { item_id: itemId }));
  return getItemRequest(itemId);
};

export const disposeItemRequest = async (itemId: string, payload: { outcome: DisposalOutcome; note?: string }) => {
  check(await supabase.rpc('dispose_item', { item_id: itemId, outcome: payload.outcome, note: payload.note ?? null }));
  return getItemRequest(itemId);
};

export const getAnalyticsRequest = async (): Promise<Analytics> => {
  const data = check(await supabase.rpc('guard_analytics', { weeks: 8 })) as {
    total: number;
    returned: number;
    return_rate: number;
    median_days_to_return: number | null;
    hot_spots: { label: string; count: number }[];
    top_categories: { label: string; count: number }[];
    weekly: { week_start: string; lost: number; found: number; returned: number }[];
  };
  return {
    total: data.total,
    returned: data.returned,
    returnRate: Number(data.return_rate),
    medianDaysToReturn: data.median_days_to_return === null ? null : Number(data.median_days_to_return),
    hotSpots: data.hot_spots,
    topCategories: data.top_categories,
    weekly: data.weekly.map((week) => ({ weekStart: week.week_start, lost: week.lost, found: week.found, returned: week.returned })),
  };
};

export const getAuditLogRequest = async (page = 1): Promise<AuditPage> => {
  const limit = 50;
  const from = (page - 1) * limit;
  const result = await supabase.from('audit_log').select('*', { count: 'exact' }).order('created_at', { ascending: false }).range(from, from + limit - 1);
  const rows = check(result) as { id: number; actor_id: string | null; actor_name: string; actor_role: string; action: string; target_type: string; target_id: string | null; summary: string; created_at: string }[];
  const total = result.count ?? rows.length;
  return {
    entries: rows.map((row) => ({
      _id: String(row.id),
      actor: row.actor_id ? { _id: row.actor_id, name: row.actor_name, role: row.actor_role } : null,
      actorRole: row.actor_role,
      action: row.action,
      targetType: row.target_type,
      targetId: row.target_id ?? '',
      summary: row.summary,
      createdAt: row.created_at,
    })),
    page,
    total,
    totalPages: Math.max(Math.ceil(total / limit), 1),
  };
};

interface UserRow {
  id: string;
  name: string;
  email: string;
  role: import('../types/user').UserRole;
  suspended_at: string | null;
  suspended_reason: string | null;
  created_at: string;
  reports?: number;
  claims?: number;
  rejected_claims?: number;
}

const toManagedUser = (row: UserRow): ManagedUser => ({
  id: row.id,
  name: row.name,
  email: row.email,
  role: row.role,
  emailVerified: true,
  suspendedAt: row.suspended_at ?? undefined,
  suspendedReason: row.suspended_reason ?? undefined,
  createdAt: row.created_at,
  reports: row.reports,
  claims: row.claims,
  rejectedClaims: row.rejected_claims,
});

export const listUsersRequest = async (params: { search?: string; role?: string; status?: string; page?: number }) => {
  const data = check(await supabase.rpc('list_users', {
    search: params.search ?? null,
    role_filter: params.role ?? null,
    suspended_only: params.status === 'suspended',
    page: params.page ?? 1,
  })) as { users: UserRow[]; page: number; total: number; total_pages: number };
  return { users: data.users.map(toManagedUser), page: data.page, total: data.total, totalPages: data.total_pages };
};

export const getUserHistoryRequest = async (id: string): Promise<UserHistory> => {
  const [profile, history] = await Promise.all([
    supabase.from('profiles').select('id, name, email, role, suspended_at, suspended_reason, created_at').eq('id', id).single(),
    supabase.rpc('user_history', { user_id: id }),
  ]);
  const data = check(history) as {
    claims: { id: string; item_title: string; item_exists: boolean; status: UserHistory['claims'][number]['status']; decision_note: string | null; created_at: string }[];
    reports: { id: string; title: string; type: string; status: string; created_at: string }[];
    flags_filed: number;
  };
  return {
    user: toManagedUser(check(profile) as UserRow),
    claims: data.claims.map((claim) => ({
      _id: claim.id,
      item: claim.item_exists ? { _id: '', title: claim.item_title, type: '', status: '' } : null,
      claimant: '',
      status: claim.status,
      studentName: '',
      contactNumber: '',
      decisionNote: claim.decision_note ?? undefined,
      createdAt: claim.created_at,
      updatedAt: claim.created_at,
    })),
    reports: data.reports.map((report) => ({ _id: report.id, title: report.title, type: report.type, status: report.status, createdAt: report.created_at })),
    flagsFiled: data.flags_filed,
  };
};

export const setUserRoleRequest = async (id: string, role: import('../types/user').UserRole, reason: string): Promise<ManagedUser> => {
  check(await supabase.rpc('set_user_role', { user_id: id, new_role: role, reason }));
  return (await getUserHistoryRequest(id)).user;
};

export const setUserSuspensionRequest = async (id: string, suspended: boolean, reason: string): Promise<ManagedUser> => {
  check(await supabase.rpc('set_user_suspension', { user_id: id, suspend: suspended, reason }));
  return (await getUserHistoryRequest(id)).user;
};
