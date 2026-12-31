import { describe, expect, it } from 'vitest';
import { ITEM_STATES, REQUEST_STATES, itemState, requestState, sortRequests } from './states';

describe('what a student sees', () => {
  it('has a label and an explanation for every state', () => {
    for (const state of REQUEST_STATES) {
      expect(requestState(state).label.length).toBeGreaterThan(3);
      expect(requestState(state).message.length).toBeGreaterThan(20);
    }
  });

  it('uses the wording of the design', () => {
    expect(requestState('NOT_AT_DESK').message).toBe("Not at the desk. We'll tell you if that changes.");
    expect(requestState('BEING_CHECKED').label).toBe('Being checked');
  });

  it('never hints that an item is there before approval', () => {
    for (const state of ['NOT_AT_DESK', 'QUESTIONS', 'BEING_CHECKED', 'REJECTED', 'WITHDRAWN', 'EXPIRED'] as const) {
      expect(requestState(state).message).not.toMatch(/match|found your|we have/i);
      expect(requestState(state).tone).not.toBe('ready');
    }
  });

  it('puts requests that need the student first', () => {
    const list = [
      { id: 'a', state: 'EXPIRED', created_at: '2026-12-05' }, { id: 'b', state: 'BEING_CHECKED', created_at: '2026-12-04' },
      { id: 'c', state: 'QUESTIONS', created_at: '2026-12-01' }, { id: 'd', state: 'APPROVED', created_at: '2026-12-02' },
    ] as const;
    expect(sortRequests([...list]).map((r) => r.id)).toEqual(['d', 'c', 'b', 'a']);
  });
});

it('names every item state for staff', () => {
  for (const state of ITEM_STATES) expect(itemState(state).label.length).toBeGreaterThan(3);
});
