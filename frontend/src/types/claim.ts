import type { Item } from './item';
import type { User } from './user';

export const CLAIM_STATUSES = [
  'PENDING',
  'ACCEPTED',
  'REJECTED',
  'WITHDRAWN',
] as const;

export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

export interface ClaimItemSummary extends Pick<Item, '_id' | 'title' | 'type' | 'category' | 'location' | 'status' | 'image' | 'contactInfo' | 'custody' | 'verificationQuestion'> {
  images?: Item['images'];
  reporter: Item['reporter'];
}

export interface Claim {
  _id: string;
  /** null once the report has been deleted */
  item: ClaimItemSummary | string | null;
  claimant: (Pick<User, 'id' | 'name' | 'email' | 'role'> & { _id?: string }) | string;
  status: ClaimStatus;
  studentName: string;
  contactNumber: string;
  rollNumber?: string;
  studyYear?: string;
  message?: string;
  verificationAnswer?: string;
  decisionNote?: string;
  decidedAt?: string;
  /** Only ever sent to the claimant (and guards at the desk). */
  pickupCode?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ClaimPayload {
  itemId: string;
  studentName: string;
  contactNumber: string;
  rollNumber?: string;
  studyYear?: string;
  message?: string;
  verificationAnswer?: string;
}

export interface ClaimMessage {
  _id: string;
  claim: string;
  sender: { _id: string; name: string; role: string } | string;
  body: string;
  readAt?: string;
  createdAt: string;
}
