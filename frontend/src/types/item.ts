import type { User } from './user';
import type { PlaceFilter, PlaceValue } from './campus';

export const ITEM_TYPES = ['LOST', 'FOUND'] as const;
export const ITEM_STATUSES = ['OPEN', 'CLAIMED', 'RETURNED', 'ARCHIVED'] as const;
export const MAX_ITEM_IMAGES = 4;
export const ITEM_CATEGORIES = [
  'Electronics',
  'ID Cards',
  'Wallets',
  'Keys',
  'Books',
  'Study Material',
  'Stationery',
  'Bags',
  'Clothing',
  'Accessories',
  'Other',
] as const;
export const CAMPUS_LOCATIONS = [
  'Library',
  'Canteen',
  'Canteen Area',
  'Main Building',
  'Labs',
  'Computer Lab',
  'Auditorium',
  'Parking',
  'Parking Lot',
  'Sports Ground',
  'Sports Field',
  'Hostel',
  'Other',
] as const;

export type ItemType = (typeof ITEM_TYPES)[number];
export type ItemStatus = (typeof ITEM_STATUSES)[number];
export type ItemCategory = (typeof ITEM_CATEGORIES)[number];
export type CampusLocation = (typeof CAMPUS_LOCATIONS)[number];
export type ItemCustody = 'WITH_REPORTER' | 'AT_DESK';
export type DisposalOutcome = 'DONATED' | 'DISPOSED';

export interface ItemImage {
  url: string;
  publicId: string;
}

export interface Item {
  _id: string;
  title: string;
  description: string;
  type: ItemType;
  category: ItemCategory;
  /** A label written by the database, e.g. "A2 building, 1st floor, Library". */
  location: string;
  /** Where on the campus model. Missing on old reports nobody has placed. */
  buildingCode?: string;
  floorLevel?: number;
  areaId?: string;
  itemDate: string;
  status: ItemStatus;
  contactInfo: string;
  /** First photo (kept for older screens); `images` holds all of them. */
  image?: ItemImage;
  images: ItemImage[];
  verificationQuestion?: string;
  /** Only sent to the reporter and guards. */
  verificationSecret?: string;
  custody?: ItemCustody;
  deskReceivedAt?: string;
  lastActiveAt?: string;
  archivedAt?: string;
  disposal?: {
    outcome: DisposalOutcome;
    note?: string;
    at: string;
  };
  claimedBy?: {
    studentName: string;
    rollNumber?: string;
    studyYear?: string;
    contactNumber: string;
    claimedDate: string;
  };
  returnedTo?: {
    name: string;
    email?: string;
    studentId?: string;
    phone?: string;
    returnDate: string;
  };
  // email is only sent to signed-in viewers; claimedBy/returnedTo only to the owner or a guard.
  reporter: (Pick<User, 'id' | 'name' | 'role'> & { email?: string; _id?: string }) | string;
  createdAt: string;
  updatedAt: string;
}

export interface ItemPayload {
  title: string;
  description: string;
  type: ItemType;
  category: ItemCategory;
  /** Building, floor and area. Left out when an existing report's place is unchanged. */
  place?: PlaceValue;
  itemDate: string;
  contactInfo: string;
  verificationQuestion?: string;
  verificationSecret?: string;
  /** New photos to upload. */
  images?: File[];
  /** publicIds of existing photos to remove (edit only). */
  removeImageIds?: string[];
}

export interface ItemPage {
  items: Item[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ItemFilters extends PlaceFilter {
  search?: string;
  type?: ItemType | '';
  category?: ItemCategory | '';
  location?: CampusLocation | '';
  status?: ItemStatus | '';
  fromDate?: string;
  toDate?: string;
  /** Only reports created at or after this ISO timestamp. */
  createdSince?: string;
}

/** All photos of an item, newest API shape first, legacy single image second. */
export const getItemImages = (item: Pick<Item, 'images' | 'image'>): ItemImage[] =>
  item.images?.length ? item.images : item.image?.url ? [item.image] : [];
