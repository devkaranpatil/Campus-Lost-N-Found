/**
 * Provides frontend API wrappers and auth request handling for the client.
 *
 * File: frontend/src/api/notifications.ts
 */

import api from './axios';
import type { Notification } from '../types/notification';

export const getNotificationsRequest = async (): Promise<{
  notifications: Notification[];
  unreadCount: number;
}> => {
  const { data } = await api.get('/notifications');
  return data;
};

export const markNotificationReadRequest = async (id: string): Promise<void> => {
  await api.patch(`/notifications/${id}/read`);
};

export const markAllNotificationsReadRequest = async (): Promise<void> => {
  await api.patch('/notifications/read-all');
};
