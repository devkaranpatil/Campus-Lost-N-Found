/**
 * Shared backend utility helpers used across the application.
 *
 * File: frontend/src/utils/itemOwner.ts
 */

import type { Item } from '../types/item';
import type { User } from '../types/user';

export const getReporterId = (item: Item) => {
  if (typeof item.reporter === 'string') return item.reporter;
  return item.reporter.id || item.reporter._id || '';
};

export const canManageItem = (item: Item, user: User | null) => {
  if (!user) return false;
  return user.role === 'ADMIN' || getReporterId(item) === user.id;
};

export const getReporterName = (item: Item) => {
  return typeof item.reporter === 'string' ? 'Student' : item.reporter.name;
};

export const getReporterEmail = (item: Item) => {
  return typeof item.reporter === 'string' ? '' : item.reporter.email;
};
