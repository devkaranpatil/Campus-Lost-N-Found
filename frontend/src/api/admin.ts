import api from './axios';
import type { Analytics, AuditPage, PickupLookup } from '../types/admin';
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
