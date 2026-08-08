/**
 * Contains request validation rules for item.
 *
 * File: backend/src/validators/item.validator.ts
 */

import {
  CAMPUS_LOCATIONS,
  ITEM_CATEGORIES,
  ITEM_STATUSES,
  ITEM_TYPES,
  type CampusLocation,
  type ItemCategory,
  type ItemStatus,
  type ItemType,
} from '../models/Item.model';

export interface ItemInput {
  title: string;
  description: string;
  type: ItemType;
  category: ItemCategory;
  location: CampusLocation;
  itemDate: Date;
  status?: ItemStatus;
  contactInfo: string;
}

const isOneOf = <T extends readonly string[]>(
  value: unknown,
  allowed: T
): value is T[number] => {
  return typeof value === 'string' && allowed.includes(value);
};

const readString = (value: unknown) =>
  typeof value === 'string' ? value.trim() : '';

export const validateItemInput = (
  body: Record<string, unknown>,
  options: { partial?: boolean } = {}
): { valid: boolean; errors: string[]; data: Partial<ItemInput> } => {
  const errors: string[] = [];
  const data: Partial<ItemInput> = {};
  const partial = options.partial === true;

  const title = readString(body.title);
  if (title) {
    data.title = title;
  } else if (!partial) {
    errors.push('Title is required');
  }
  if (title && (title.length < 3 || title.length > 100)) {
    errors.push('Title must be between 3 and 100 characters');
  }

  const description = readString(body.description);
  if (description) {
    data.description = description;
  } else if (!partial) {
    errors.push('Description is required');
  }
  if (description && (description.length < 10 || description.length > 1000)) {
    errors.push('Description must be between 10 and 1000 characters');
  }

  if (isOneOf(body.type, ITEM_TYPES)) {
    data.type = body.type;
  } else if (!partial || body.type !== undefined) {
    errors.push('Report type must be LOST or FOUND');
  }

  if (isOneOf(body.category, ITEM_CATEGORIES)) {
    data.category = body.category;
  } else if (!partial || body.category !== undefined) {
    errors.push('Please select a valid category');
  }

  if (isOneOf(body.location, CAMPUS_LOCATIONS)) {
    data.location = body.location;
  } else if (!partial || body.location !== undefined) {
    errors.push('Please select a valid campus location');
  }

  if (body.itemDate !== undefined && body.itemDate !== '') {
    const itemDate = new Date(String(body.itemDate));
    if (Number.isNaN(itemDate.getTime())) {
      errors.push('Please provide a valid date');
    } else {
      data.itemDate = itemDate;
    }
  } else if (!partial) {
    errors.push('Date is required');
  }

  if (isOneOf(body.status, ITEM_STATUSES)) {
    data.status = body.status;
  } else if (body.status !== undefined) {
    errors.push('Please select a valid status');
  }

  const contactInfo = readString(body.contactInfo);
  if (contactInfo) {
    data.contactInfo = contactInfo;
  } else if (!partial) {
    errors.push('Contact information is required');
  }
  if (contactInfo && contactInfo.length > 160) {
    errors.push('Contact information cannot exceed 160 characters');
  }

  return { valid: errors.length === 0, errors, data };
};
