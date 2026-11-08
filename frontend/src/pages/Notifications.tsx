import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Button from '../components/common/Button';
import EmptyState from '../components/common/EmptyState';
import Icon, { type IconName } from '../components/common/Icon';
import {
  getNotificationsRequest,
  markAllNotificationsReadRequest,
  markNotificationReadRequest,
} from '../api/notifications';
import { useNotifications } from '../hooks/useNotifications';
import { notificationLink, type Notification, type NotificationType } from '../types/notification';
import { getErrorMessage } from '../utils/getErrorMessage';

const formatDate = (value: string) =>
  new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value));

const TYPE_META: Record<NotificationType, { icon: IconName; action: string }> = {
  MATCH_FOUND: { icon: 'sparkle', action: 'View found item' },
  CLAIM_RECEIVED: { icon: 'clipboard', action: 'Review claim' },
  CLAIM_ACCEPTED: { icon: 'check', action: 'See pickup code' },
  CLAIM_REJECTED: { icon: 'x-circle', action: 'View my claims' },
  MESSAGE_RECEIVED: { icon: 'mail', action: 'Open conversation' },
  ITEM_AT_DESK: { icon: 'shield', action: 'See pickup code' },
  ITEM_RETURNED: { icon: 'check', action: 'View my claims' },
  REPORT_EXPIRING: { icon: 'calendar', action: 'Keep it open' },
  REPORT_ARCHIVED: { icon: 'box', action: 'Manage report' },
};

const Notifications = () => {
  const { subscribe, refreshUnread, desktopAlerts, enableDesktopAlerts } = useNotifications();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [markingAll, setMarkingAll] = useState(false);

  const loadNotifications = useCallback(async () => {
    setError('');
    try {
      const result = await getNotificationsRequest();
      setNotifications(result.notifications);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load notifications'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  // New alerts appear here as they arrive.
  useEffect(
    () =>
      subscribe((event) => {
        if (event.event === 'notification') void loadNotifications();
      }),
    [subscribe, loadNotifications]
  );

  const markRead = async (notification: Notification) => {
    if (notification.readAt) return;
    try {
      await markNotificationReadRequest(notification._id);
      setNotifications((current) =>
        current.map((item) =>
          item._id === notification._id ? { ...item, readAt: new Date().toISOString() } : item
        )
      );
      void refreshUnread();
    } catch (err) {
      setError(getErrorMessage(err, 'Could not update notification'));
    }
  };

  const markAllRead = async () => {
    setMarkingAll(true);
    try {
      await markAllNotificationsReadRequest();
      const readAt = new Date().toISOString();
      setNotifications((current) => current.map((item) => ({ ...item, readAt: item.readAt || readAt })));
      void refreshUnread();
    } catch (err) {
      setError(getErrorMessage(err, 'Could not update notifications'));
    } finally {
      setMarkingAll(false);
    }
  };

  const unreadCount = notifications.filter((notification) => !notification.readAt).length;

  return (
    <main className="min-h-[calc(100vh-73px)] bg-slate-50">
      <section className="mx-auto max-w-4xl px-6 py-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">Alerts</p>
            <h1 className="mt-2 text-3xl font-semibold text-slate-950">Your notifications</h1>
            <p className="mt-2 text-sm text-slate-600">Matches for your lost reports, claim decisions, messages and reminders - updated live.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {desktopAlerts === 'default' && (
              <Button variant="secondary" onClick={() => void enableDesktopAlerts()}>Enable desktop alerts</Button>
            )}
            {unreadCount > 0 && (
              <Button variant="secondary" loading={markingAll} onClick={() => void markAllRead()}>
                Mark all as read
              </Button>
            )}
          </div>
        </div>
        {desktopAlerts === 'denied' && (
          <p className="mt-3 text-xs text-slate-500">Desktop alerts are blocked for this site in your browser settings.</p>
        )}

        {error && <p className="mt-6 text-sm text-red-600">{error}</p>}

        <div className="mt-8 space-y-3">
          {loading ? (
            <div className="h-40 animate-pulse rounded-lg border border-slate-200 bg-white" />
          ) : notifications.length === 0 ? (
            <EmptyState
              title="No alerts yet"
              message="When a found item may match your lost report, someone claims your report, or a claim is decided, it will appear here and can also be sent to your email."
              action={<Link to="/report/lost"><Button>Report a lost item</Button></Link>}
            />
          ) : (
            notifications.map((notification) => {
              const meta = TYPE_META[notification.type] ?? TYPE_META.MATCH_FOUND;
              return (
                <article
                  key={notification._id}
                  className={`rounded-lg border bg-white p-5 shadow-sm ${notification.readAt ? 'border-slate-200' : 'border-slate-900'}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 gap-3">
                      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-white" aria-hidden="true">
                        <Icon name={meta.icon} size={16} />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-semibold text-slate-950">{notification.title}</h2>
                          {!notification.readAt && <span className="rounded-full bg-slate-900 px-2 py-0.5 text-xs font-medium text-white">New</span>}
                        </div>
                        <p className="mt-1 text-sm text-slate-600">{notification.message}</p>
                        <p className="mt-2 text-xs text-slate-400">{formatDate(notification.createdAt)}</p>
                      </div>
                    </div>
                    <Link to={notificationLink(notification)} onClick={() => void markRead(notification)}>
                      <Button variant="secondary">{meta.action}</Button>
                    </Link>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </section>
    </main>
  );
};

export default Notifications;
