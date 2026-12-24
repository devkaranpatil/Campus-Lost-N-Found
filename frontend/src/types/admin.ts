import type { Claim } from './claim';
import type { Item } from './item';

export interface Analytics {
  total: number;
  returned: number;
  returnRate: number;
  medianDaysToReturn: number | null;
  hotSpots: { label: string; count: number }[];
  topCategories: { label: string; count: number }[];
  weekly: { weekStart: string; lost: number; found: number; returned: number }[];
}

export interface AuditEntry {
  _id: string;
  actor: { _id: string; name: string; role: string } | null;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt: string;
}

export interface AuditPage {
  entries: AuditEntry[];
  page: number;
  total: number;
  totalPages: number;
}

export interface PickupLookup extends Omit<Claim, 'item' | 'claimant'> {
  item: (Pick<Item, '_id' | 'title' | 'type' | 'category' | 'location' | 'status' | 'custody' | 'image' | 'images' | 'verificationQuestion' | 'verificationSecret'>) | null;
  claimant: { _id: string; name: string; email: string } | null;
}

export interface ManagedUser {
  id: string;
  name: string;
  email: string;
  role: import('./user').UserRole;
  emailVerified: boolean;
  suspendedAt?: string;
  suspendedReason?: string;
  createdAt: string;
  reports?: number;
  claims?: number;
  rejectedClaims?: number;
}

export interface UserHistory {
  user: ManagedUser;
  claims: (Omit<Claim, 'item'> & { item: { _id: string; title: string; type: string; status: string } | null })[];
  reports: { _id: string; title: string; type: string; status: string; createdAt: string }[];
  flagsFiled: number;
}
