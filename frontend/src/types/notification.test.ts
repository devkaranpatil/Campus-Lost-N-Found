import { expect, it } from 'vitest';
import { notificationLink } from './notification';

it('opens the page an alert names, and the archive for pages that are gone', () => {
  expect(notificationLink({ link: '/requests/1' })).toBe('/requests/1');
  expect(notificationLink({ link: '/items/1' })).toBe('/earlier');
  expect(notificationLink({ link: '/claims' })).toBe('/earlier');
  expect(notificationLink({ link: '/receipts' })).toBe('/receipts');
  expect(notificationLink({})).toBe('/notifications');
});
