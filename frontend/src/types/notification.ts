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
