import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { getNotificationsRequest } from '../api/notifications';
import { openLiveStream, type LiveEvent } from '../api/liveStream';
import { useAuth } from '../hooks/useAuth';
import { isPushEnabledHere } from '../push/webPush';
import { NotificationsContext, type NotificationsContextValue } from './notifications.context';

type LiveNotification = { title: string; message: string; link?: string };

const permissionState = (): NotificationsContextValue['desktopAlerts'] =>
  typeof window === 'undefined' || !('Notification' in window) ? 'unsupported' : window.Notification.permission;

/** Shows a system notification while the tab is in the background. */
const showDesktopAlert = async (alert: LiveNotification, open: (link: string) => void) => {
  // With push enabled the service worker already shows it - don't show it twice.
  if (permissionState() !== 'granted' || !document.hidden || isPushEnabledHere()) return;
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
    return openLiveStream((event) => {
      if (event.event === 'notification') {
        setUnreadCount((count) => count + 1);
        void showDesktopAlert(event.data as LiveNotification, navigate);
      }
      listeners.current.forEach((listener) => listener(event));
    });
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
