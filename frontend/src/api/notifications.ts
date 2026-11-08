import { check, supabase, toNotification, type NotificationRow } from './supabase';
import type { Notification } from '../types/notification';

export const getNotificationsRequest = async (): Promise<{ notifications: Notification[]; unreadCount: number }> => {
  const userId = (await supabase.auth.getUser()).data.user?.id ?? '';
  const [list, unread] = await Promise.all([
    supabase.from('notifications').select('*').eq('recipient_id', userId).order('created_at', { ascending: false }).limit(100),
    supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('recipient_id', userId).is('read_at', null),
  ]);
  return { notifications: (check(list) as NotificationRow[]).map(toNotification), unreadCount: unread.count ?? 0 };
};

export const markNotificationReadRequest = async (id: string): Promise<void> => {
  check(await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id));
};

export const markAllNotificationsReadRequest = async (): Promise<void> => {
  check(await supabase.rpc('mark_all_notifications_read'));
};
