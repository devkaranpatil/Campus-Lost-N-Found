import api from './axios';
import type { Item, ItemFilters, ItemPayload, ItemStatus } from '../types/item';

interface ItemResponse {
  item: Item;
}

interface ItemsResponse {
  items: Item[];
}

const cleanFilters = (filters: ItemFilters = {}) => {
  return Object.fromEntries(
    Object.entries(filters).filter(([, value]) => value !== undefined && value !== '')
  );
};

const toItemRequestBody = (payload: Partial<ItemPayload>) => {
  if (!payload.image) {
    return payload;
  }

  const formData = new FormData();
  Object.entries(payload).forEach(([key, value]) => {
    if (value === undefined) return;
    formData.append(key, value);
  });

  return formData;
};

export const getItemsRequest = async (
  filters: ItemFilters = {}
): Promise<Item[]> => {
  const { data } = await api.get<ItemsResponse>('/items', {
    params: cleanFilters(filters),
  });
  return data.items;
};

export const getRecentItemsRequest = async (limit = 8): Promise<Item[]> => {
  const { data } = await api.get<ItemsResponse>('/items/recent', {
    params: { limit },
  });
  return data.items;
};

export const searchItemsRequest = async (q: string): Promise<Item[]> => {
  const { data } = await api.get<ItemsResponse>('/items/search', {
    params: { q },
  });
  return data.items;
};

export const getMyItemsRequest = async (): Promise<Item[]> => {
  const { data } = await api.get<ItemsResponse>('/items/my');
  return data.items;
};

export const getItemRequest = async (id: string): Promise<Item> => {
  const { data } = await api.get<ItemResponse>(`/items/${id}`);
  return data.item;
};

export const createItemRequest = async (payload: ItemPayload): Promise<Item> => {
  const { data } = await api.post<ItemResponse>(
    '/items',
    toItemRequestBody(payload)
  );
  return data.item;
};

export const updateItemRequest = async (
  id: string,
  payload: Partial<ItemPayload>
): Promise<Item> => {
  const { data } = await api.patch<ItemResponse>(
    `/items/${id}`,
    toItemRequestBody(payload)
  );
  return data.item;
};

export const updateItemStatusRequest = async (
  id: string,
  status: ItemStatus
): Promise<Item> => {
  const { data } = await api.patch<ItemResponse>(`/items/${id}/status`, {
    status,
  });
  return data.item;
};

export const claimItemRequest = async (
  id: string,
  payload: {
    studentName: string;
    contactNumber: string;
    rollNumber?: string;
    studentId?: string;
    studyYear?: string;
    studentYear?: string;
  }
): Promise<Item> => {
  const { data } = await api.patch<ItemResponse>(`/items/${id}/claim`, payload);
  return data.item;
};

export const markItemReturnedRequest = async (
  id: string,
  payload: {
    name: string;
    email?: string;
    studentId?: string;
    phone?: string;
  }
): Promise<Item> => {
  const { data } = await api.patch<ItemResponse>(`/items/${id}/return`, payload);
  return data.item;
};

export const deleteItemRequest = async (id: string): Promise<void> => {
  await api.delete(`/items/${id}`);
};
