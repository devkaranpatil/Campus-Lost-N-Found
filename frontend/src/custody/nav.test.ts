import { describe, expect, it } from 'vitest';
import { currentItem, NAV, phoneItems } from './nav';

describe('the page marked as open in the left panel', () => {
  it('follows the tab in the address', () => {
    expect(currentItem('ADMIN', '/admin', '?tab=count')?.label).toBe('Stock count');
    expect(currentItem('GUARD', '/desk', '?tab=handover')?.label).toBe('Hand over');
  });
  it('is the first page without a tab, or with one that does not exist', () => {
    expect(currentItem('PRINCIPAL', '/principal', '')?.label).toBe('Cases');
    expect(currentItem('PRINCIPAL', '/principal', '?tab=nonsense')?.label).toBe('Cases');
  });
  it('stays on the list while one of its records is open', () => {
    expect(currentItem('ADMIN', '/admin/cases/1', '')?.label).toBe('Review queue');
    expect(currentItem('STUDENT', '/requests/1', '')?.label).toBe('My requests');
  });
  it('ignores other query parts and pages outside the panel', () => {
    expect(currentItem('PRINCIPAL', '/principal', '?tab=trace&tag=1001')?.label).toBe('Trace an item');
    expect(currentItem('STUDENT', '/account', '?tab=security')).toBeUndefined();
  });
});

it('every phone entry is a page of that role', () => {
  for (const role of Object.keys(NAV) as (keyof typeof NAV)[]) expect(phoneItems(role).every(Boolean)).toBe(true);
});
