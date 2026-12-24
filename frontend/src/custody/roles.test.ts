import { describe, expect, it } from 'vitest';
import { afterSignIn, homeFor, roleLabel } from './roles';

describe('where each role goes', () => {
  it('opens the right home page', () => {
    expect(homeFor('STUDENT')).toBe('/requests');
    expect(homeFor('GUARD')).toBe('/desk');
    expect(homeFor('ADMIN')).toBe('/admin');
    expect(homeFor('PRINCIPAL')).toBe('/principal');
    expect(homeFor(undefined)).toBe('/');
  });

  it('returns to the page someone asked for before signing in', () => {
    expect(afterSignIn('STUDENT', { pathname: '/requests/1', search: '' })).toBe('/requests/1');
    expect(afterSignIn('ADMIN', { pathname: '/admin', search: '?tab=items' })).toBe('/admin?tab=items');
    expect(afterSignIn('GUARD', undefined)).toBe('/desk');
  });

  it('names each role', () => {
    expect(roleLabel('PRINCIPAL')).toBe('Principal');
    expect(roleLabel('GUARD')).toBe('Guard');
  });
});
