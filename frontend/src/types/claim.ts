/**
 * TypeScript interface and type declarations used by the frontend.
 *
 * File: frontend/src/types/claim.ts
 */

import type { Item } from './item';
import type { User } from './user';

export const CLAIM_STATUSES = [
  'PENDING',
  'ACCEPTED',
  'REJECTED',
  'WITHDRAWN',
] as const;

export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

export interface ClaimItemSummary extends Pick<Item, '_id' | 'title' | 'type' | 'category' | 'location' | 'status' | 'image' | 'contactInfo'> {
  reporter: Item['reporter'];
}

export interface Claim {
  _id: string;
  item: ClaimItemSummary | string;
  claimant: (Pick<User, 'id' | 'name' | 'email' | 'role'> & { _id?: string }) | string;
  status: ClaimStatus;
  studentName: string;
  contactNumber: string;
  rollNumber?: string;
  studyYear?: string;
  message?: string;
  decisionNote?: string;
  decidedAt?: string;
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
}
