/** Alerts sent now. Older types (claims, reports) can still be in someone's list. */
export type NotificationType =
  | 'REQUEST_UPDATE'
  | 'MESSAGE_RECEIVED'
  | 'FINDER_RECEIPT'
  | 'REVIEW_NEEDED'
  | 'OVERSIGHT';

export interface Notification {
  _id: string;
  type: NotificationType | (string & {});
  title: string;
  message: string;
  link?: string;
  readAt?: string;
  createdAt: string;
}

/** Pages of the old app that an earlier alert may point at. */
const OLD_PAGES = /^\/(items|claims|report|browse)(\/|$)/;

/** Where an alert should take the user. */
export const notificationLink = (notification: Pick<Notification, 'link'>) =>
  !notification.link ? '/notifications' : OLD_PAGES.test(notification.link) ? '/earlier' : notification.link;
