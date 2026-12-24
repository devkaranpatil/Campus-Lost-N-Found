import { createClient, type PostgrestError } from '@supabase/supabase-js';
import type { Item, ItemImage } from '../types/item';
import type { Claim, ClaimMessage } from '../types/claim';
import type { Notification } from '../types/notification';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;

/** All campus data lives in the `campus` schema; auth is Supabase Auth. */
export const supabase = createClient(url, key, {
  db: { schema: 'campus' },
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

export const PHOTO_BUCKET = 'campus-item-images';

/** Errors carry the database's own message (e.g. "Only open reports can be claimed"). */
export class ApiError extends Error {}

export const check = <T>(result: { data: T; error: PostgrestError | { message: string } | null }): T => {
  if (result.error) throw new ApiError(result.error.message);
  return result.data;
};

export const photoUrl = (path: string) => supabase.storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;

// --- row types (snake_case, as stored) ---------------------------------------------
export interface ItemRow {
  id: string;
  reporter_id: string;
  reporter_name: string;
  type: Item['type'];
  title: string;
  description: string;
  category: Item['category'];
  location: Item['location'];
  building_code?: string | null;
  floor_level?: number | null;
  area_id?: string | null;
  item_date: string;
  status: Item['status'];
  contact_info: string;
  verification_question: string | null;
  custody: 'WITH_REPORTER' | 'AT_DESK';
  desk_received_at: string | null;
  last_active_at: string;
  archived_at: string | null;
  returned_at: string | null;
  disposal_outcome: 'DONATED' | 'DISPOSED' | null;
  disposal_note: string | null;
  disposed_at: string | null;
  created_at: string;
  updated_at: string;
  item_images?: { storage_path: string; position: number }[];
  claims?: ClaimRow[];
  item_secrets?: { verification_secret: string } | { verification_secret: string }[] | null;
}

export interface ClaimRow {
  id: string;
  item_id: string | null;
  item_title?: string;
  claimant_id: string;
  status: Claim['status'];
  student_name: string;
  contact_number: string;
  roll_number: string | null;
  study_year: string | null;
  message: string | null;
  verification_answer: string | null;
  decision_note: string | null;
  decided_at: string | null;
  completed_at: string | null;
  created_at: string;
  items?: ItemRow | null;
  claim_codes?: { pickup_code: string } | { pickup_code: string }[] | null;
}

/** Item columns most screens need, with photos and (where RLS allows) claims. */
export const ITEM_SELECT = '*, item_images(storage_path, position)';
export const ITEM_WITH_CLAIMS_SELECT =
  '*, item_images(storage_path, position), claims(id, status, student_name, roll_number, study_year, contact_number, decided_at, completed_at)';

const one = <T>(value: T | T[] | null | undefined): T | undefined => (Array.isArray(value) ? value[0] : value ?? undefined);

export const toImages = (rows: ItemRow['item_images']): ItemImage[] =>
  [...(rows ?? [])]
    .sort((a, b) => a.position - b.position)
    .map((image) => ({ url: photoUrl(image.storage_path), publicId: image.storage_path }));

export const toItem = (row: ItemRow): Item => {
  const images = toImages(row.item_images);
  const accepted = row.claims?.find((claim) => claim.status === 'ACCEPTED');
  const secret = one(row.item_secrets);
  return {
    _id: row.id,
    title: row.title,
    description: row.description,
    type: row.type,
    category: row.category,
    location: row.location,
    buildingCode: row.building_code ?? undefined,
    floorLevel: row.floor_level ?? undefined,
    areaId: row.area_id ?? undefined,
    itemDate: row.item_date,
    status: row.status,
    contactInfo: row.contact_info,
    image: images[0],
    images,
    verificationQuestion: row.verification_question ?? undefined,
    verificationSecret: secret?.verification_secret,
    custody: row.custody,
    deskReceivedAt: row.desk_received_at ?? undefined,
    lastActiveAt: row.last_active_at,
    archivedAt: row.archived_at ?? undefined,
    disposal: row.disposal_outcome
      ? { outcome: row.disposal_outcome, note: row.disposal_note ?? undefined, at: row.disposed_at ?? row.updated_at }
      : undefined,
    claimedBy: accepted
      ? {
          studentName: accepted.student_name,
          rollNumber: accepted.roll_number ?? undefined,
          studyYear: accepted.study_year ?? undefined,
          contactNumber: accepted.contact_number,
          claimedDate: accepted.decided_at ?? accepted.created_at,
        }
      : undefined,
    returnedTo:
      row.status === 'RETURNED' && row.returned_at
        ? { name: accepted?.student_name ?? 'Returned', phone: accepted?.contact_number, returnDate: row.returned_at }
        : undefined,
    reporter: { _id: row.reporter_id, id: row.reporter_id, name: row.reporter_name, role: 'STUDENT' },
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
};

export const toClaim = (row: ClaimRow): Claim => {
  const item = row.items ? toItem(row.items) : null;
  return {
    _id: row.id,
    item: item
      ? {
          _id: item._id,
          title: item.title,
          type: item.type,
          category: item.category,
          location: item.location,
          status: item.status,
          image: item.image,
          images: item.images,
          contactInfo: item.contactInfo,
          custody: item.custody,
          verificationQuestion: item.verificationQuestion,
          reporter: item.reporter,
        }
      : null,
    claimant: { _id: row.claimant_id, id: row.claimant_id, name: row.student_name, email: '', role: 'STUDENT' },
    status: row.status,
    studentName: row.student_name,
    contactNumber: row.contact_number,
    rollNumber: row.roll_number ?? undefined,
    studyYear: row.study_year ?? undefined,
    message: row.message ?? undefined,
    verificationAnswer: row.verification_answer ?? undefined,
    decisionNote: row.decision_note ?? undefined,
    decidedAt: row.decided_at ?? undefined,
    pickupCode: one(row.claim_codes)?.pickup_code,
    completedAt: row.completed_at ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.decided_at ?? row.created_at,
  };
};

export interface MessageRow {
  id: string;
  claim_id: string;
  sender_id: string;
  sender_name: string;
  sender_role: string;
  body: string;
  read_at: string | null;
  created_at: string;
}

export const toMessage = (row: MessageRow): ClaimMessage => ({
  _id: row.id,
  claim: row.claim_id,
  sender: { _id: row.sender_id, name: row.sender_name, role: row.sender_role },
  body: row.body,
  readAt: row.read_at ?? undefined,
  createdAt: row.created_at,
});

export interface NotificationRow {
  id: string;
  type: Notification['type'];
  title: string;
  message: string;
  link: string;
  item_id: string | null;
  matched_item_id: string | null;
  claim_id: string | null;
  read_at: string | null;
  created_at: string;
}

export const toNotification = (row: NotificationRow): Notification => ({
  _id: row.id,
  type: row.type,
  title: row.title,
  message: row.message,
  link: row.link,
  sourceItem: row.item_id,
  matchedItem: row.matched_item_id,
  claim: row.claim_id ?? undefined,
  readAt: row.read_at ?? undefined,
  createdAt: row.created_at,
});

/** Runs the embed-item function (meaning vector + match alerts). Never blocks the caller on failure. */
export const embedItem = async (itemId: string): Promise<number> => {
  try {
    const { data } = await supabase.functions.invoke<{ alerts_created: number }>('embed-item', { body: { item_id: itemId } });
    return data?.alerts_created ?? 0;
  } catch {
    return 0;
  }
};
