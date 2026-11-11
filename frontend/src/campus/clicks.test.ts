import { describe, expect, it } from 'vitest';
import { placeForClick } from './clicks';

const hit = (place: string | null) => ({ place });

describe('placeForClick', () => {
  it('gives the click to the nearest place when no building is open', () => {
    expect(placeForClick([hit('A1'), hit('A2'), hit(null)], null)).toBe('A1');
    expect(placeForClick([hit('A3'), hit(null)], null)).toBe('A3');
  });

  it('gives the click to the open building when it is hit directly', () => {
    expect(placeForClick([hit('A2'), hit('A2'), hit(null)], 'A2')).toBe('A2');
  });

  it('gives the click to the open building when a faded place stands in front of it', () => {
    expect(placeForClick([hit('A1'), hit('A2'), hit('A2'), hit(null)], 'A2')).toBe('A2');
  });

  it('gives the click to the faded place when nothing of the open building is behind it', () => {
    expect(placeForClick([hit('A1'), hit(null)], 'A2')).toBe('A1');
  });

  it('belongs to no place when the ground is hit first, or nothing is hit', () => {
    expect(placeForClick([hit(null)], 'A2')).toBeNull();
    expect(placeForClick([hit(null)], null)).toBeNull();
    expect(placeForClick([], 'A2')).toBeNull();
  });
});
