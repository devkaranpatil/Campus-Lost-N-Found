import {
  ApiError,
  ITEM_SELECT,
  ITEM_WITH_CLAIMS_SELECT,
  PHOTO_BUCKET,
  check,
  embedItem,
  supabase,
  toItem,
  type ItemRow,
} from './supabase';
import type { Item, ItemFilters, ItemPage, ItemPayload, ItemStatus } from '../types/item';
import type { LocationCount } from '../types/map';

/** Uploads photos into the user's folder and records them on the report. */
const addPhotos = async (itemId: string, files: File[], startAt: number) => {
  const userId = (await supabase.auth.getUser()).data.user?.id;
  if (!userId) throw new ApiError('Sign in first');
  for (const [index, file] of files.entries()) {
    const extension = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    const path = `${userId}/${itemId}/${crypto.randomUUID()}.${extension}`;
    check(await supabase.storage.from(PHOTO_BUCKET).upload(path, file, { contentType: file.type, upsert: false }));
    check(await supabase.from('item_images').insert({ item_id: itemId, storage_path: path, position: startAt + index }));
  }
};

const saveSecret = async (itemId: string, secret: string | undefined) => {
  if (secret === undefined) return;
  if (secret.trim()) {
    check(await supabase.from('item_secrets').upsert({ item_id: itemId, verification_secret: secret.trim() }));
  } else {
    check(await supabase.from('item_secrets').delete().eq('item_id', itemId));
  }
};

const fields = (payload: Partial<ItemPayload>) => {
  const row: Record<string, unknown> = {};
  if (payload.title !== undefined) row.title = payload.title.trim();
  if (payload.description !== undefined) row.description = payload.description.trim();
  if (payload.type !== undefined) row.type = payload.type;
  if (payload.category !== undefined) row.category = payload.category;
  if (payload.place) {
    row.building_code = payload.place.buildingCode;
    row.floor_level = payload.place.floorLevel;
    row.area_id = payload.place.areaId;
  }
  if (payload.itemDate !== undefined) row.item_date = payload.itemDate;
  if (payload.contactInfo !== undefined) row.contact_info = payload.contactInfo.trim();
  if (payload.verificationQuestion !== undefined) row.verification_question = payload.verificationQuestion.trim() || null;
  return row;
};

/**
 * Signed-out visitors may read reports but not claims or secrets, and asking
 * PostgREST to embed a table the role can't read fails the whole request.
 */
const signedIn = async () => Boolean((await supabase.auth.getSession()).data.session);
const listSelect = async (): Promise<string> => (await signedIn() ? ITEM_WITH_CLAIMS_SELECT : ITEM_SELECT);

/** One page of reports, newest first. Owners and guards also get claim details (RLS decides). */
export const getItemsPageRequest = async (filters: ItemFilters = {}, page = 1, limit = 24): Promise<ItemPage> => {
  let query = supabase.from('items').select(await listSelect(), { count: 'exact' });
  if (filters.type) query = query.eq('type', filters.type);
  if (filters.category) query = query.eq('category', filters.category);
  if (filters.location) query = query.eq('location', filters.location);
  if (filters.unplaced) query = query.is('building_code', null);
  if (filters.buildingCode) query = query.eq('building_code', filters.buildingCode);
  if (filters.floorLevel === null) query = query.is('floor_level', null);
  else if (filters.floorLevel !== undefined) query = query.eq('floor_level', filters.floorLevel);
  if (filters.areaId) query = query.eq('area_id', filters.areaId);
  if (filters.createdSince) query = query.gte('created_at', filters.createdSince);
  if (filters.status) query = query.eq('status', filters.status);
  if (filters.fromDate) query = query.gte('item_date', filters.fromDate);
  if (filters.toDate) query = query.lte('item_date', filters.toDate);
  if (filters.search?.trim()) query = query.textSearch('search', filters.search.trim(), { type: 'websearch', config: 'english' });
  const from = (page - 1) * limit;
  const result = await query.order('created_at', { ascending: false }).range(from, from + limit - 1);
  const rows = check(result) as unknown as ItemRow[];
  const total = result.count ?? rows.length;
  return { items: rows.map(toItem), page, limit, total, totalPages: Math.max(Math.ceil(total / limit), 1) };
};

/** Every matching report (the guard desk), page by page. */
export const getAllItemsRequest = async (filters: ItemFilters = {}): Promise<Item[]> => {
  const first = await getItemsPageRequest(filters, 1, 200);
  const rest = await Promise.all(
    Array.from({ length: first.totalPages - 1 }, (_, index) => getItemsPageRequest(filters, index + 2, 200))
  );
  return [first, ...rest].flatMap((page) => page.items);
};

export const getRecentItemsRequest = async (limit = 8): Promise<Item[]> => {
  const rows = check(await supabase.from('items').select(ITEM_SELECT).eq('status', 'OPEN').order('created_at', { ascending: false }).limit(limit));
  return (rows as ItemRow[]).map(toItem);
};

export const searchItemsRequest = async (q: string): Promise<Item[]> =>
  (await getItemsPageRequest({ search: q }, 1, 100)).items;

export const getMyItemsRequest = async (): Promise<Item[]> => {
  const userId = (await supabase.auth.getUser()).data.user?.id;
  const rows = check(await supabase.from('items').select(ITEM_WITH_CLAIMS_SELECT).eq('reporter_id', userId ?? '').order('created_at', { ascending: false }));
  return (rows as ItemRow[]).map(toItem);
};

export const getItemRequest = async (id: string): Promise<Item> => {
  const row = check(
    await supabase.from('items').select((await signedIn() ? `${ITEM_WITH_CLAIMS_SELECT}, item_secrets(verification_secret)` : ITEM_SELECT) as string).eq('id', id).maybeSingle()
  ) as ItemRow | null;
  if (!row) throw new ApiError('Report not found');
  return toItem(row);
};

export const createItemRequest = async (payload: ItemPayload): Promise<Item> => {
  const row = check(await supabase.from('items').insert(fields(payload)).select('id').single()) as { id: string };
  await saveSecret(row.id, payload.verificationSecret);
  if (payload.images?.length) await addPhotos(row.id, payload.images.slice(0, 4), 0);
  await embedItem(row.id);
  return getItemRequest(row.id);
};

export const updateItemRequest = async (id: string, payload: Partial<ItemPayload>): Promise<Item> => {
  const changes = fields(payload);
  delete changes.type;
  if (Object.keys(changes).length) check(await supabase.from('items').update(changes).eq('id', id));
  await saveSecret(id, payload.verificationSecret);

  const removed = payload.removeImageIds ?? [];
  if (removed.length) {
    check(await supabase.from('item_images').delete().eq('item_id', id).in('storage_path', removed));
    await supabase.storage.from(PHOTO_BUCKET).remove(removed);
  }
  if (payload.images?.length) {
    const existing = check(await supabase.from('item_images').select('position').eq('item_id', id)) as { position: number }[];
    if (existing.length + payload.images.length > 4) throw new ApiError('A report can have at most 4 photos');
    await addPhotos(id, payload.images, Math.max(-1, ...existing.map((image) => image.position)) + 1);
  }
  if (changes.title || changes.description || changes.category) await embedItem(id);
  return getItemRequest(id);
};

export const updateItemStatusRequest = async (id: string, status: ItemStatus): Promise<Item> => {
  check(await supabase.rpc('set_item_status', { item_id: id, new_status: status }));
  return getItemRequest(id);
};

/** Manual "mark returned" without a pickup code (reporter or guard). */
export const markItemReturnedRequest = async (id: string, _payload?: unknown): Promise<Item> => {
  void _payload;
  check(await supabase.rpc('set_item_status', { item_id: id, new_status: 'RETURNED' }));
  return getItemRequest(id);
};

export const renewItemRequest = async (id: string): Promise<Item> => {
  check(await supabase.rpc('renew_item', { item_id: id }));
  return getItemRequest(id);
};

export const deleteItemRequest = async (id: string): Promise<void> => {
  const photos = check(await supabase.from('item_images').select('storage_path').eq('item_id', id)) as { storage_path: string }[];
  check(await supabase.from('items').delete().eq('id', id));
  if (photos.length) await supabase.storage.from(PHOTO_BUCKET).remove(photos.map((photo) => photo.storage_path));
};

/** Reports per campus location, for the heat maps. status 'ALL' includes closed reports. */
export const getMapSummaryRequest = async (params: {
  type?: 'LOST' | 'FOUND' | '';
  status?: 'OPEN' | 'RETURNED' | 'ALL';
  days?: number;
}): Promise<LocationCount[]> => {
  const rows = check(
    await supabase.rpc('map_summary', {
      report_type: params.type || null,
      status_filter: params.status ?? 'OPEN',
      days: params.days || null,
    })
  ) as { location: string; total: number; lost: number; found: number }[];
  return rows.map((row) => ({ location: row.location, total: Number(row.total), lost: Number(row.lost), found: Number(row.found) }));
};
