/**
 * TypeScript interface and type declarations used by the frontend.
 *
 * File: frontend/src/types/notification.ts
 */

import type { Item } from './item';

export interface Notification {
  _id: string;
  type: 'MATCH_FOUND';
  title: string;
  message: string;
  sourceItem: Item | string | null;
  matchedItem: Item | string | null;
  readAt?: string;
  createdAt: string;
}
