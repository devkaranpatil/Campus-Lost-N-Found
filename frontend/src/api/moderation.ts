import { ITEM_SELECT, check, supabase, toItem, type ItemRow } from './supabase';
import type { ModerationReport, ReportReason } from '../types/moderation';

export interface AdminStats {
  items: {
    open: number;
    claimed: number;
    returned: number;
    archived: number;
    total: number;
  };
  pendingReports: number;
}

interface ReportRow {
  id: string;
  item_id: string | null;
  item_title: string;
  reported_by: string;
  reason: ReportReason;
  details: string | null;
  status: ModerationReport['status'];
  resolution_note: string | null;
  item_deleted: boolean;
  created_at: string;
  resolved_at: string | null;
  items: ItemRow | null;
  profiles: { name: string; email: string } | null;
}

const toReport = (row: ReportRow): ModerationReport => {
  const item = row.items ? toItem(row.items) : null;
  return {
    _id: row.id,
    item: item ? { _id: item._id, title: item.title, type: item.type, category: item.category, location: item.location, status: item.status, image: item.image } : null,
    reportedBy: { _id: row.reported_by, id: row.reported_by, name: row.profiles?.name ?? 'A student', email: row.profiles?.email ?? '', role: 'STUDENT' },
    reason: row.reason,
    details: row.details ?? undefined,
    status: row.status,
    resolutionNote: row.resolution_note ?? undefined,
    itemDeleted: row.item_deleted,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at ?? undefined,
  };
};

export const createReportRequest = async (itemId: string, payload: { reason: ReportReason; details?: string }): Promise<void> => {
  check(await supabase.from('moderation_reports').insert({ item_id: itemId, reason: payload.reason, details: payload.details?.trim() || null }));
};

export const getAdminReportsRequest = async (status?: string): Promise<ModerationReport[]> => {
  let query = supabase
    .from('moderation_reports')
    .select(`*, items(${ITEM_SELECT}), profiles!moderation_reports_reported_by_fkey(name, email)`)
    .order('created_at', { ascending: false });
  if (status) query = query.eq('status', status);
  return (check(await query) as unknown as ReportRow[]).map(toReport);
};

export const resolveReportRequest = async (
  id: string,
  payload: { action: 'RESOLVE' | 'DISMISS'; resolutionNote?: string; deleteItem?: boolean }
): Promise<void> => {
  check(await supabase.rpc('resolve_report', {
    report_id: id,
    action: payload.action,
    note: payload.resolutionNote ?? null,
    delete_item: payload.deleteItem ?? false,
  }));
};

export const getAdminStatsRequest = async (): Promise<AdminStats> => {
  const data = check(await supabase.rpc('guard_analytics', { weeks: 1 })) as {
    total: number;
    by_status: Record<string, number>;
    pending_flags: number;
  };
  return {
    items: {
      open: data.by_status.OPEN ?? 0,
      claimed: data.by_status.CLAIMED ?? 0,
      returned: data.by_status.RETURNED ?? 0,
      archived: data.by_status.ARCHIVED ?? 0,
      total: data.total,
    },
    pendingReports: data.pending_flags,
  };
};
