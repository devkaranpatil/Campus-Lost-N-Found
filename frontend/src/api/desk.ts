import { ApiError, check, invokeFunction, supabase } from './supabase';
import { shrinkPhoto } from '../custody/photos';
import type { ItemState } from '../custody/states';
import type {
  Correction, CorrectionChanges, DeskItemWithDetails, DeskSettings, LoggedItem, NewDeskItem, PhotoRef, ReleaseCheck, ReleaseResult,
} from '../types/custody';

const DESK_BUCKET = 'campus-desk-photos';
export const ITEM_SELECT =
  '*, details:desk_item_details(description, marks), photos:desk_item_photos(bucket, storage_path, position), receipt:finder_receipts(finder_name, finder_contact)';
export const ITEMS_PER_PAGE = 24;

/** Where each picked photo was uploaded, so trying again after an error doesn't upload it twice. */
const uploaded = new WeakMap<File, string>();

const uploadPhoto = async (userId: string, file: File) => {
  const known = uploaded.get(file);
  if (known) return known;
  const photo = await shrinkPhoto(file);
  const path = `${userId}/${crypto.randomUUID()}.${photo.type === 'image/jpeg' ? 'jpg' : photo.type.replace('image/', '')}`;
  check(await supabase.storage.from(DESK_BUCKET).upload(path, photo, { contentType: photo.type }));
  uploaded.set(file, path);
  return path;
};

/**
 * Compares unread items with open requests, a few at a time. Failing is fine:
 * the next call tries again. True when at least one item was read.
 */
export const matchWaitingItems = async (): Promise<boolean> => {
  let read = false;
  try {
    for (let round = 0; round < 20; round += 1) {
      const { matched, more } = await invokeFunction<{ matched: number; more: boolean }>('embed-item', {}, 'Matching is not available');
      read ||= matched > 0;
      if (!more || matched === 0) break;
    }
  } catch {
    // The items stay marked "Not matched yet".
  }
  return read;
};

export const logDeskItem = async (item: NewDeskItem): Promise<LoggedItem> => {
  const userId = (await supabase.auth.getSession()).data.session?.user.id;
  if (!userId) throw new ApiError('Sign in first');
  const photo_paths: string[] = [];
  for (const file of item.photos) photo_paths.push(await uploadPhoto(userId, file));
  const { data, error } = await supabase.rpc('log_desk_item', {
    item_title: item.title, item_description: item.description, item_category: item.category,
    building: item.building_code, floor: item.floor_level, area: item.area_id, marks: item.marks, valuable: item.valuable,
    finder_name: item.finder_name, finder_contact: item.finder_contact, finder_email: item.finder_email || null, photo_paths,
  });
  // The photos belong to one item only, so a repeat means the first try went through.
  if (error?.code === '23505') throw new ApiError('This item was already logged. Check Items held for its tag.');
  if (error?.code === '23514') throw new ApiError('Check the details: a title of 3 to 100 characters and a description of at least 10.');
  if (error) throw new ApiError(error.message);
  void matchWaitingItems();
  return data as LoggedItem;
};

export const lookupRelease = async (tag: number, code: string) =>
  check(await supabase.rpc('lookup_release', { item_tag: tag, pickup_code: code })) as ReleaseCheck;

export const completeRelease = async (release: { tag: number; code: string; idChecked: boolean; deviceUnlocked: boolean | null; deviceNote: string }) =>
  check(await supabase.rpc('complete_release', {
    item_tag: release.tag, pickup_code: release.code, id_checked: release.idChecked,
    device_unlocked: release.deviceUnlocked, device_note: release.deviceNote || null,
  })) as ReleaseResult;

export interface ItemQuery { states?: ItemState[]; search?: string; page?: number; place?: { /** Items moved from the old app without a building. */ unplaced?: boolean; buildingCode?: string; floorLevel?: number | null; areaId?: string }; since?: string }

export const getDeskItems = async ({ states, search = '', page = 1, place, since }: ItemQuery) => {
  let query = supabase.from('desk_items').select(ITEM_SELECT, { count: 'exact' });
  if (states?.length) query = query.in('state', states);
  const text = search.trim();
  if (/^#?\d+$/.test(text)) query = query.eq('tag', Number(text.replace('#', '')));
  else if (text) query = query.ilike('title', `%${text.replace(/[\\%_]/g, '\\$&')}%`);
  if (place?.unplaced) query = query.is('building_code', null);
  if (place?.buildingCode) query = query.eq('building_code', place.buildingCode);
  if (place?.areaId) query = query.eq('area_id', place.areaId);
  else if (place?.floorLevel === null) query = query.is('floor_level', null);
  else if (place?.floorLevel !== undefined) query = query.eq('floor_level', place.floorLevel);
  if (since) query = query.gte('received_at', since);
  const from = (page - 1) * ITEMS_PER_PAGE;
  const { data, error, count } = await query.order('received_at', { ascending: false }).order('tag', { ascending: false }).range(from, from + ITEMS_PER_PAGE - 1);
  if (error) throw new ApiError(error.message);
  return { items: data as unknown as DeskItemWithDetails[], total: count ?? 0 };
};

export const getItemsWaitingForMatch = async () => new Set(check(await supabase.rpc('items_waiting_for_match')) as string[]);
export const getDeskSettings = async () => check(await supabase.rpc('desk_settings')) as DeskSettings;

export const askCorrection = async (itemId: string, changes: CorrectionChanges, reason: string) => {
  check(await supabase.rpc('ask_correction', { for_item: itemId, changes, reason }));
};
export const setHighValue = async (itemId: string, valuable: boolean, reason: string) => {
  check(await supabase.rpc('set_high_value', { for_item: itemId, valuable, reason }));
};

/** A guard gets their own corrections; admins and the principal get everyone's. */
export const getCorrections = async (pendingOnly = false) => {
  let query = supabase.from('item_corrections').select(`*, item:desk_items(${ITEM_SELECT}), asker:profiles!item_corrections_asked_by_fkey(name)`);
  if (pendingOnly) query = query.eq('status', 'PENDING');
  return check(await query.order('asked_at', { ascending: false }).limit(100)) as unknown as Correction[];
};

const signed = new Map<string, { url: string; until: number }>();
const LINK_SECONDS = 600;

/** Short-lived links for private photos. Photos this person may not see are left out. */
export const getPhotoUrls = async (photos: PhotoRef[]): Promise<string[]> => {
  const key = (photo: PhotoRef) => `${photo.bucket}/${photo.path}`;
  const stale = photos.filter((photo) => (signed.get(key(photo))?.until ?? 0) < Date.now());
  for (const bucket of new Set(stale.map((photo) => photo.bucket))) {
    const paths = stale.filter((photo) => photo.bucket === bucket).map((photo) => photo.path);
    const links = check(await supabase.storage.from(bucket).createSignedUrls(paths, LINK_SECONDS));
    links?.forEach((link) => {
      if (link.signedUrl && link.path) signed.set(`${bucket}/${link.path}`, { url: link.signedUrl, until: Date.now() + (LINK_SECONDS - 60) * 1000 });
    });
  }
  return photos.map((photo) => signed.get(key(photo))?.url).filter((url): url is string => Boolean(url));
};
/** Links must not outlive the session on a shared desk computer. */
export const forgetPhotoUrls = () => signed.clear();
