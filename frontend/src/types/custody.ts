/** Rows and results of the custody functions, named as the database names them. */
import type { CaseState, ItemState, RequestState } from '../custody/states';
import type { ItemCategory } from './item';
import type { UserRole } from './user';

export interface PhotoRef { bucket: string; path: string }

// --- student ---------------------------------------------------------------------
export interface RequestSummary {
  id: string; title: string; category: ItemCategory; location: string; lost_on: string; created_at: string; state: RequestState;
}
export interface RequestDetails extends RequestSummary {
  description: string;
  closed_at: string | null;
  reason: string | null;
  collect_by: string | null;
  can_appeal: boolean;
  code: string | null;
  code_locked: boolean;
  /** Only once approved. */
  item: { tag: number; title: string; returned_at: string | null; photos: PhotoRef[] } | null;
}
export interface RequestMessage {
  id: number; request_id: string; sender_kind: 'ASSISTANT' | 'STUDENT' | 'ADMIN' | 'PRINCIPAL';
  sender_name: string; body: string; created_at: string;
}
export interface Receipt { code: string; category: ItemCategory; logged_at: string; status: 'Held' | 'Returned' | 'Closed' }
export interface NewRequest {
  title: string; description: string; category: ItemCategory; building_code: string; floor_level: number | null; area_id: string | null;
  lost_on: string; roll_number: string; contact_number: string;
}

// --- items -----------------------------------------------------------------------
export interface DeskItem {
  id: string; tag: number; title: string; category: ItemCategory; /** Empty only on a few items moved from the old app. */ building_code: string | null; floor_level: number | null; area_id: string | null;
  location: string; high_value: boolean; state: ItemState; received_at: string; logged_by: string | null; logged_by_name: string;
  returned_at: string | null; collector_name: string | null; collector_roll: string | null; moved_from: string | null;
}
export interface DeskItemWithDetails extends DeskItem {
  details: { description: string; marks: string } | null;
  photos: { bucket: string; storage_path: string; position: number }[];
  /** Reviewers only; empty for guards. */
  receipt: { finder_name: string | null; finder_contact: string | null } | null;
}
export interface NewDeskItem {
  title: string; description: string; category: ItemCategory; building_code: string; floor_level: number | null; area_id: string | null;
  marks: string; valuable: boolean; finder_name: string; finder_contact: string; finder_email: string; photos: File[];
}
export interface LoggedItem { item_id: string; tag: number; receipt: string; high_value: boolean; finder_linked: boolean }
export type ReleaseCheck =
  | { ok: false; message: string }
  | { ok: true; item_id: string; tag: number; title: string; category: ItemCategory; student_name: string; roll_number: string; photos: PhotoRef[] };
export type ReleaseResult = { ok: false; message: string } | { ok: true; tag: number; title: string; student_name: string };

export type CorrectionChanges = Partial<Pick<DeskItem, 'title' | 'category' | 'building_code' | 'floor_level' | 'area_id'> & { description: string; marks: string }>;
export interface Correction {
  id: string; item_id: string; changes: CorrectionChanges; reason: string; asked_at: string; asked_by: string | null;
  status: 'PENDING' | 'APPROVED' | 'REFUSED'; decision_reason: string | null; decided_at: string | null;
  item: DeskItemWithDetails | null; asker: { name: string } | null;
}
export interface DeskSettings { high_value_categories: ItemCategory[]; disposal_after_days: number; collect_days: number }

// --- review ---------------------------------------------------------------------
export interface QueueEntry {
  id: string; title: string; category: ItemCategory; location: string; lost_on: string; state: CaseState;
  principal_because: string | null; appealed: boolean; updated_at: string;
}
export interface CaseMatch {
  state: 'SUGGESTED' | 'CHOSEN' | 'RULED_OUT'; source: 'AUTO' | 'STAFF'; strength: number | null; item: DeskItem;
  description: string; marks: string; photos: PhotoRef[]; finder_is_student: boolean;
}
export interface Decision {
  id: number; item_id: string | null; decider_name: string; level: 'ADMIN' | 'PRINCIPAL';
  outcome: 'APPROVED' | 'REJECTED' | 'ESCALATED' | 'SENT_BACK' | 'REVOKED'; reason: string; created_at: string;
}
export interface Case {
  request: {
    id: string; student_name: string; roll_number: string; contact_number: string; title: string; description: string; category: ItemCategory;
    location: string; lost_on: string; state: CaseState; item_id: string | null; principal_because: string | null; collect_by: string | null;
    close_reason: string | null; created_at: string; appealed_at: string | null;
  };
  code_locked: boolean;
  student: { requests: number; rejected: number; suspended: boolean };
  messages: RequestMessage[];
  notes: { id: number; author_name: string; body: string; created_at: string }[];
  decisions: Decision[];
  matches: CaseMatch[];
}
export interface StockCount { id: string; started_at: string; finished_at: string | null }
export interface StockLine { item_id: string; present: boolean | null; item: Pick<DeskItem, 'tag' | 'title' | 'category' | 'state'> }
export interface Disposal {
  id: string; item_id: string; outcome: 'DONATED' | 'DISPOSED'; recipient: string; reason: string; proposed_at: string; approved: boolean | null;
  decision_reason: string | null; item: Pick<DeskItem, 'tag' | 'title' | 'category' | 'location' | 'received_at'> | null; proposer: { name: string } | null;
}
export interface Person {
  id: string; name: string; email: string; role: UserRole; suspended_at: string | null; suspended_reason: string | null; created_at: string;
  requests: number; rejected_requests: number;
}
export interface PeoplePage { users: Person[]; page: number; total: number; total_pages: number }
export interface Insights {
  items: number; at_desk: number; returned: number; requests: number; waiting: number; median_days_to_return: number | null;
  hot_spots: { label: string; count: number }[]; top_categories: { label: string; count: number }[];
  weekly: { week_start: string; requests: number; items: number; returned: number }[];
}

// --- oversight --------------------------------------------------------------------
export interface LogEntry {
  id: number; actor_id: string | null; actor_name: string; actor_role: string; action: string; target_type: string; target_id: string | null;
  reason: string | null; old_values: unknown; new_values: unknown; created_at: string; prev_hash: string; hash: string;
}
export type LogCheck = { ok: true; checked: number; latest_hash: string } | { ok: false; checked: number; broken_at: number };
export interface RedFlag { kind: string; target_id: string; other_id: string | null; count: number; tag: number | null; subject: string }
export interface ItemTrace {
  item: DeskItem; description: string; marks: string; photos: PhotoRef[];
  finder: { receipt: string; name: string | null; contact: string | null } | null;
  requests: { id: string; title: string; student_name: string; state: CaseState }[];
  events: LogEntry[];
}
