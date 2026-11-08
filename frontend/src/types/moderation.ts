import type { Item } from './item';
import type { User } from './user';

export const REPORT_REASONS = [
  'SPAM',
  'INAPPROPRIATE',
  'FAKE_POST',
  'WRONG_INFORMATION',
  'OTHER',
] as const;

export const REPORT_REASON_LABELS: Record<(typeof REPORT_REASONS)[number], string> = {
  SPAM: 'Spam',
  INAPPROPRIATE: 'Inappropriate content',
  FAKE_POST: 'Fake / hoax post',
  WRONG_INFORMATION: 'Wrong information',
  OTHER: 'Other',
};

export type ReportReason = (typeof REPORT_REASONS)[number];

export const MODERATION_STATUSES = ['PENDING', 'RESOLVED', 'DISMISSED'] as const;
export type ModerationStatus = (typeof MODERATION_STATUSES)[number];

export interface ModerationReport {
  _id: string;
  /** null once the report has been deleted */
  item: Pick<Item, '_id' | 'title' | 'type' | 'category' | 'location' | 'status' | 'image'> | string | null;
  reportedBy: (Pick<User, 'id' | 'name' | 'email' | 'role'> & { _id?: string }) | string;
  reason: ReportReason;
  details?: string;
  status: ModerationStatus;
  resolutionNote?: string;
  itemDeleted: boolean;
  createdAt: string;
  resolvedAt?: string;
}
