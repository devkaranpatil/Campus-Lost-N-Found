/**
 * Frontend page component rendered by the application router.
 *
 * File: frontend/src/pages/Notifications.tsx
 */

import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Button from '../components/common/Button';
import EmptyState from '../components/common/EmptyState';
import {
  getNotificationsRequest,
  markAllNotificationsReadRequest,
  markNotificationReadRequest,
} from '../api/notifications';
import type { Notification } from '../types/notification';
import { getErrorMessage } from '../utils/getErrorMessage';

const formatDate = (value: string) =>
  new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value));

const getItemId = (item: Notification['sourceItem']) =>
  typeof item === 'string' ? item : item?._id;

const Notifications = () => {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [markingAll, setMarkingAll] = useState(false);
  const loaded = useRef(false);

  const loadNotifications = async () => {
    setError('');
    setLoading(true);
    try {
      const result = await getNotificationsRequest();
      setNotifications(result.notifications);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load notifications'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    void loadNotifications();
  }, []);

  const markRead = async (notification: Notification) => {
    if (notification.readAt) return;
    try {
      await markNotificationReadRequest(notification._id);
      setNotifications((current) =>
        current.map((item) =>
          item._id === notification._id ? { ...item, readAt: new Date().toISOString() } : item
        )
      );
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
            <p className="mt-2 text-sm text-slate-600">We alert you when a newly reported found item may match one of your lost reports.</p>
          </div>
          {unreadCount > 0 && (
            <Button variant="secondary" loading={markingAll} onClick={() => void markAllRead()}>
              Mark all as read
            </Button>
          )}
        </div>

        {error && <p className="mt-6 text-sm text-red-600">{error}</p>}

        <div className="mt-8 space-y-3">
          {loading ? (
            <div className="h-40 animate-pulse rounded-lg border border-slate-200 bg-white" />
          ) : notifications.length === 0 ? (
            <EmptyState
              title="No alerts yet"
              message="When we find a likely match for one of your lost reports, it will appear here and can also be sent to your email."
              action={<Link to="/report/lost"><Button>Report a lost item</Button></Link>}
            />
          ) : (
            notifications.map((notification) => {
              const itemId = getItemId(notification.sourceItem);
              return (
                <article
                  key={notification._id}
                  className={`rounded-lg border p-5 shadow-sm transition ${
                    notification.readAt ? 'border-slate-200 bg-white' : 'border-slate-300 bg-slate-100'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 gap-3">
                      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-sm text-white" aria-hidden="true">!</span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-semibold text-slate-950">{notification.title}</h2>
                          {!notification.readAt && <span className="rounded-full bg-slate-900 px-2 py-0.5 text-xs font-medium text-white">New</span>}
                        </div>
                        <p className="mt-1 text-sm text-slate-600">{notification.message}</p>
                        <p className="mt-2 text-xs text-slate-400">{formatDate(notification.createdAt)}</p>
                      </div>
                    </div>
                    {itemId && (
                      <Link to={`/items/${itemId}`} onClick={() => void markRead(notification)}>
                        <Button variant="secondary">View found item</Button>
                      </Link>
                    )}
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
