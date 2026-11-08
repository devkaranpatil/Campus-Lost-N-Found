import {
  CAMPUS_LOCATIONS,
  ITEM_CATEGORIES,
  ITEM_TYPES,
  type CampusLocation,
  type ItemCategory,
  type ItemType,
} from '../models/Item.model';
import { readString } from './helpers';

export interface ItemInput {
  title: string;
  description: string;
  type: ItemType;
  category: ItemCategory;
  location: CampusLocation;
  itemDate: Date;
  contactInfo: string;
  verificationQuestion?: string;
  verificationSecret?: string;
}

const isOneOf = <T extends readonly string[]>(
  value: unknown,
  allowed: T
): value is T[number] => {
  return typeof value === 'string' && allowed.includes(value);
};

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

  // `status` is deliberately not accepted here: new reports always start
  // OPEN, CLAIMED only happens by accepting a claim, and manual changes go
  // through PATCH /api/items/:id/status. Any status in the body is ignored.

  const contactInfo = readString(body.contactInfo);
  if (contactInfo) {
    data.contactInfo = contactInfo;
  } else if (!partial) {
    errors.push('Contact information is required');
  }
  if (contactInfo && contactInfo.length > 160) {
    errors.push('Contact information cannot exceed 160 characters');
  }

  // Optional ownership check: a public question plus the private answer.
  // Sending an empty string clears it.
  for (const [field, label] of [
    ['verificationQuestion', 'Verification question'],
    ['verificationSecret', 'Verification answer'],
  ] as const) {
    if (body[field] === undefined) continue;
    const value = readString(body[field]);
    if (value.length > 200) errors.push(`${label} cannot exceed 200 characters`);
    data[field] = value || undefined;
  }

  return { valid: errors.length === 0, errors, data };
};
