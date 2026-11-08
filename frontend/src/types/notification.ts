import type { Item } from './item';

export type NotificationType =
  | 'MATCH_FOUND'
  | 'CLAIM_RECEIVED'
  | 'CLAIM_ACCEPTED'
  | 'CLAIM_REJECTED'
  | 'MESSAGE_RECEIVED'
  | 'ITEM_AT_DESK'
  | 'ITEM_RETURNED'
  | 'REPORT_EXPIRING'
  | 'REPORT_ARCHIVED';

export interface Notification {
  _id: string;
  type: NotificationType;
  title: string;
  message: string;
  /** In-app path to open; missing on alerts created before links existed. */
  link?: string;
  sourceItem: Item | string | null;
  matchedItem?: Item | string | null;
  claim?: string;
  readAt?: string;
  createdAt: string;
}

/** Where an alert should take the user. */
export const notificationLink = (notification: Notification) => {
  if (notification.link) return notification.link;
  const item = notification.sourceItem;
  const id = typeof item === 'string' ? item : item?._id;
  return id ? `/items/${id}` : '/notifications';
};
