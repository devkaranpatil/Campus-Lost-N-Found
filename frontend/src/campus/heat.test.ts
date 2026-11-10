import { describe, expect, it } from 'vitest';
import type { HeatRow } from '../types/campus';
import { HEAT_STOPS, NEUTRAL, buildHeatIndex, floorKey, heatColor, heatShare, scaleMax } from './heat';

const row = (buildingCode: string | null, floorLevel: number | null, areaId: string | null, lost: number, found: number): HeatRow => ({
  buildingCode, floorLevel, areaId, total: lost + found, lost, found,
});

describe('buildHeatIndex', () => {
  const index = buildHeatIndex([
    row('A2', 1, 'library', 2, 1),
    row('A2', 1, null, 0, 1),
    row('A2', 3, null, 1, 0),
    row('CANTEEN', null, null, 0, 2),
    row('LAWN', null, null, 1, 0),
    row('OTHER', null, null, 9, 0),
    row(null, null, null, 0, 4),
  ]);

  it('rolls rows up to floors and buildings', () => {
    expect(index.buildings.get('A2')).toEqual({ total: 5, lost: 3, found: 2 });
    expect(index.floors.get(floorKey('A2', 1))).toEqual({ total: 4, lost: 2, found: 2 });
    expect(index.floors.get(floorKey('A2', 3))).toEqual({ total: 1, lost: 1, found: 0 });
    expect(index.areas.get('library')).toEqual({ total: 3, lost: 2, found: 1 });
  });

  it('keeps reports with no floor apart from real floors', () => {
    expect(index.floors.get(floorKey('CANTEEN', null))).toEqual({ total: 2, lost: 0, found: 2 });
    expect(index.floors.has(floorKey('CANTEEN', 0))).toBe(false);
  });

  it('counts unplaced old reports separately', () => {
    expect(index.unplaced).toEqual({ total: 4, lost: 0, found: 4 });
    expect(index.buildings.has('null')).toBe(false);
  });

  it('leaves "not sure" out of the colour scale', () => {
    expect(index.buildings.get('OTHER')!.total).toBe(9);
    expect(index.maxBuilding).toBe(5);
    expect(index.maxFloor).toBe(4);
  });

  it('copes with no rows and with broken rows', () => {
    const empty = buildHeatIndex([]);
    expect(empty.maxBuilding).toBe(0);
    expect(empty.unplaced.total).toBe(0);
    const broken = buildHeatIndex([row('A1', 0, null, 0, 0), { ...row('A1', 1, null, 1, 0), total: Number.NaN }]);
    expect(broken.buildings.size).toBe(0);
  });
});

describe('heat colours', () => {
  it('is neutral when there is nothing to show', () => {
    expect(heatColor(0, 10)).toBe(NEUTRAL.light);
    expect(heatColor(0, 0, 'dark')).toBe(NEUTRAL.dark);
    expect(heatColor(Number.NaN, Number.NaN)).toBe(NEUTRAL.light);
  });

  it('never returns a broken colour', () => {
    for (const [count, max] of [[1, 0], [3, 1], [100, 2], [1, Number.NaN], [7, 7]]) {
      expect(heatColor(count, max)).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('does not make a lone report look like an emergency', () => {
    expect(scaleMax(1)).toBe(4);
    expect(heatShare(1, 1)).toBe(0.25);
    expect(heatColor(1, 1)).not.toBe(HEAT_STOPS[HEAT_STOPS.length - 1]);
  });

  it('gets hotter as counts rise, up to the last stop', () => {
    expect(heatShare(2, 10)).toBeLessThan(heatShare(6, 10));
    expect(heatShare(50, 10)).toBe(1);
    expect(heatColor(10, 10)).toBe(HEAT_STOPS[HEAT_STOPS.length - 1]);
  });
});
