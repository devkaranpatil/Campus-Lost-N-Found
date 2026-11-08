import api from './axios';
import type { Analytics, AuditPage, ManagedUser, PickupLookup, UserHistory } from '../types/admin';
import type { DisposalOutcome, Item } from '../types/item';

export const lookupPickupRequest = async (code: string): Promise<PickupLookup> => {
  const { data } = await api.get<{ claim: PickupLookup }>(`/admin/pickup/${encodeURIComponent(code.trim())}`);
  return data.claim;
};

export const completePickupRequest = async (code: string): Promise<Item> => {
  const { data } = await api.post<{ item: Item }>(`/admin/pickup/${encodeURIComponent(code.trim())}/complete`);
  return data.item;
};

export const markAtDeskRequest = async (itemId: string): Promise<Item> => {
  const { data } = await api.patch<{ item: Item }>(`/admin/items/${itemId}/desk`);
  return data.item;
};

export const disposeItemRequest = async (
  itemId: string,
  payload: { outcome: DisposalOutcome; note?: string }
): Promise<Item> => {
  const { data } = await api.patch<{ item: Item }>(`/admin/items/${itemId}/dispose`, payload);
  return data.item;
};

export const getAnalyticsRequest = async (): Promise<Analytics> => {
  const { data } = await api.get<Analytics>('/admin/analytics');
  return data;
};

export const getAuditLogRequest = async (page = 1): Promise<AuditPage> => {
  const { data } = await api.get<AuditPage>('/admin/audit', { params: { page, limit: 50 } });
  return data;
};

export const listUsersRequest = async (params: { search?: string; role?: string; status?: string; page?: number }) => {
  const { data } = await api.get<{ users: ManagedUser[]; page: number; total: number; totalPages: number }>('/admin/users', { params });
  return data;
};

export const getUserHistoryRequest = async (id: string): Promise<UserHistory> => {
  const { data } = await api.get<UserHistory>(`/admin/users/${id}`);
  return data;
};

export const setUserRoleRequest = async (id: string, role: 'USER' | 'ADMIN'): Promise<ManagedUser> => {
  const { data } = await api.patch<{ user: ManagedUser }>(`/admin/users/${id}/role`, { role });
  return data.user;
};

export const setUserSuspensionRequest = async (id: string, suspended: boolean, reason?: string): Promise<ManagedUser> => {
  const { data } = await api.patch<{ user: ManagedUser }>(`/admin/users/${id}/suspend`, { suspended, reason });
  return data.user;
};
