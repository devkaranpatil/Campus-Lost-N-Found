import api from './axios';
import type { Item, ItemFilters, ItemPage, ItemPayload, ItemStatus } from '../types/item';
import type { LocationCount } from '../types/map';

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

/** JSON when there are no files; multipart FormData when photos change. */
const toItemRequestBody = (payload: Partial<ItemPayload>) => {
  const { images = [], removeImageIds = [], ...fields } = payload;
  if (images.length === 0 && removeImageIds.length === 0) {
    return fields;
  }

  const formData = new FormData();
  Object.entries(fields).forEach(([key, value]) => {
    if (value === undefined) return;
    formData.append(key, String(value));
  });
  images.forEach((file) => formData.append('images', file));
  if (removeImageIds.length > 0) {
    formData.append('removeImageIds', JSON.stringify(removeImageIds));
  }

  return formData;
};

/** One page of reports, newest first. */
export const getItemsPageRequest = async (
  filters: ItemFilters = {},
  page = 1,
  limit = 24
): Promise<ItemPage> => {
  const { data } = await api.get<ItemPage>('/items', {
    params: { ...cleanFilters(filters), page, limit },
  });
  return data;
};

/** Every matching report, fetched page by page (used by the guard desk). */
export const getAllItemsRequest = async (
  filters: ItemFilters = {}
): Promise<Item[]> => {
  const first = await getItemsPageRequest(filters, 1, 100);
  const rest = await Promise.all(
    Array.from({ length: first.totalPages - 1 }, (_, index) =>
      getItemsPageRequest(filters, index + 2, 100)
    )
  );
  return [first, ...rest].flatMap((page) => page.items);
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

/** Restarts an open report's expiry clock. */
export const renewItemRequest = async (id: string): Promise<Item> => {
  const { data } = await api.patch<ItemResponse>(`/items/${id}/renew`);
  return data.item;
};

export const deleteItemRequest = async (id: string): Promise<void> => {
  await api.delete(`/items/${id}`);
};

/** Reports per campus location, for the heat maps. status 'ALL' includes closed reports. */
export const getMapSummaryRequest = async (params: {
  type?: 'LOST' | 'FOUND' | '';
  status?: 'OPEN' | 'RETURNED' | 'ALL';
  days?: number;
}): Promise<LocationCount[]> => {
  const { data } = await api.get<{ locations: LocationCount[] }>('/items/map-summary', {
    params: { type: params.type || undefined, status: params.status, days: params.days || undefined },
  });
  return data.locations;
};
