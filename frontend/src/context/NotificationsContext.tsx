import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { getNotificationsRequest } from '../api/notifications';
import { supabase, toMessage, toNotification, type MessageRow, type NotificationRow } from '../api/supabase';
import { useAuth } from '../hooks/useAuth';
import { NotificationsContext, type LiveEvent, type NotificationsContextValue } from './notifications.context';

const permissionState = (): NotificationsContextValue['desktopAlerts'] =>
  typeof window === 'undefined' || !('Notification' in window) ? 'unsupported' : window.Notification.permission;

/** Shows a system notification while the tab is in the background. */
const showDesktopAlert = async (alert: { title: string; message: string; link?: string }, open: (link: string) => void) => {
  if (permissionState() !== 'granted' || !document.hidden) return;
  const link = alert.link || '/notifications';
  const registration = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
  if (registration) {
    await registration.showNotification(alert.title, { body: alert.message, icon: '/icons/icon-192.png', data: { link } });
    return;
  }
  const notification = new window.Notification(alert.title, { body: alert.message, icon: '/icons/icon-192.png' });
  notification.onclick = () => {
    window.focus();
    open(link);
  };
};

/**
 * Live alerts and chat over Supabase Realtime. Row-level security decides
 * which rows reach this user: their own alerts, and messages in their claims.
 */
export const NotificationsProvider = ({ children }: { children: ReactNode }) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [unreadCount, setUnreadCount] = useState(0);
  const [desktopAlerts, setDesktopAlerts] = useState(permissionState);
  const listeners = useRef(new Set<(event: LiveEvent) => void>());

  const refreshUnread = useCallback(async () => {
    try {
      setUnreadCount((await getNotificationsRequest()).unreadCount);
    } catch {
      // Non-critical: the badge just keeps its last value.
    }
  }, []);

  const userId = user?.id;
  useEffect(() => {
    if (!userId) {
      setUnreadCount(0);
      return undefined;
    }
    void refreshUnread();
    const emit = (event: LiveEvent) => listeners.current.forEach((listener) => listener(event));

    const channel = supabase
      .channel(`campus-live-${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'campus', table: 'notifications', filter: `recipient_id=eq.${userId}` },
        (payload) => {
          const alert = toNotification(payload.new as NotificationRow);
          setUnreadCount((count) => count + 1);
          void showDesktopAlert({ title: alert.title, message: alert.message, link: alert.link }, navigate);
          emit({ event: 'notification', data: alert });
        }
      )
      .on('postgres_changes', { event: 'INSERT', schema: 'campus', table: 'messages' }, (payload) => {
        const message = toMessage(payload.new as MessageRow);
        emit({ event: 'message', data: { claimId: message.claim, message } });
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId, refreshUnread, navigate]);

  const subscribe = useCallback((listener: (event: LiveEvent) => void) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  const enableDesktopAlerts = useCallback(async () => {
    if (permissionState() === 'unsupported') return;
    setDesktopAlerts(await window.Notification.requestPermission());
  }, []);

  return (
    <NotificationsContext.Provider value={{ unreadCount, refreshUnread, subscribe, desktopAlerts, enableDesktopAlerts }}>
      {children}
    </NotificationsContext.Provider>
  );
};
