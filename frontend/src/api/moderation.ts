/**
 * Provides frontend API wrappers and auth request handling for the client.
 *
 * File: frontend/src/api/moderation.ts
 */

import api from './axios';
import type { ModerationReport, ReportReason } from '../types/moderation';

interface ReportResponse {
  report: ModerationReport;
}

interface ReportsResponse {
  reports: ModerationReport[];
}

export interface AdminStats {
  items: {
    open: number;
    claimed: number;
    returned: number;
    total: number;
  };
  pendingReports: number;
}

export const createReportRequest = async (
  itemId: string,
  payload: { reason: ReportReason; details?: string }
): Promise<ModerationReport> => {
  const { data } = await api.post<ReportResponse>(
    `/items/${itemId}/report`,
    payload
  );
  return data.report;
};

export const getAdminReportsRequest = async (
  status?: string
): Promise<ModerationReport[]> => {
  const { data } = await api.get<ReportsResponse>('/admin/reports', {
    params: status ? { status } : undefined,
  });
  return data.reports;
};

export const resolveReportRequest = async (
  id: string,
  payload: { action: 'RESOLVE' | 'DISMISS'; resolutionNote?: string; deleteItem?: boolean }
): Promise<ModerationReport> => {
  const { data } = await api.patch<ReportResponse>(
    `/admin/reports/${id}`,
    payload
  );
  return data.report;
};

export const getAdminStatsRequest = async (): Promise<AdminStats> => {
  const { data } = await api.get<AdminStats>('/admin/stats');
  return data;
};
