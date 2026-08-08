/**
 * TypeScript interface and type declarations used by the frontend.
 *
 * File: frontend/src/types/item.ts
 */

import type { User } from './user';

export const ITEM_TYPES = ['LOST', 'FOUND'] as const;
export const ITEM_STATUSES = ['OPEN', 'CLAIMED', 'RETURNED'] as const;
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

export interface Item {
  _id: string;
  title: string;
  description: string;
  type: ItemType;
  category: ItemCategory;
  location: CampusLocation;
  itemDate: string;
  status: ItemStatus;
  contactInfo: string;
  image?: {
    url: string;
    publicId: string;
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
  reporter: (Pick<User, 'id' | 'name' | 'email' | 'role'> & { _id?: string }) | string;
  createdAt: string;
  updatedAt: string;
}

export interface ItemPayload {
  title: string;
  description: string;
  type: ItemType;
  category: ItemCategory;
  location: CampusLocation;
  itemDate: string;
  status?: ItemStatus;
  contactInfo: string;
  image?: File;
}

export interface ItemFilters {
  search?: string;
  type?: ItemType | '';
  category?: ItemCategory | '';
  location?: CampusLocation | '';
  status?: ItemStatus | '';
  fromDate?: string;
  toDate?: string;
}
