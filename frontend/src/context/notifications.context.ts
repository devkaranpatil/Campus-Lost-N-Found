import { createContext } from 'react';

/** A live event pushed over Supabase Realtime. */
export interface LiveEvent {
  event: 'notification' | 'message';
  data: unknown;
}

export interface NotificationsContextValue {
  unreadCount: number;
  /** Re-reads the unread count from the server. */
  refreshUnread: () => Promise<void>;
  /** Listen to live events (`notification`, `message`); returns an unsubscribe. */
  subscribe: (listener: (event: LiveEvent) => void) => () => void;
  /** Whether desktop alerts can be / have been enabled in this browser. */
  desktopAlerts: 'unsupported' | 'default' | 'granted' | 'denied';
  enableDesktopAlerts: () => Promise<void>;
}

export const NotificationsContext = createContext<NotificationsContextValue | undefined>(undefined);
