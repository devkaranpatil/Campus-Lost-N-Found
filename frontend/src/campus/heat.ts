import { UNPLACED_CODE, type HeatRow } from '../types/campus';

export interface HeatTotals {
  total: number;
  lost: number;
  found: number;
}

export interface HeatIndex {
  buildings: Map<string, HeatTotals>;
  /** Keyed by floorKey(). A null level collects reports with no floor recorded. */
  floors: Map<string, HeatTotals>;
  /** Keyed by area id. */
  areas: Map<string, HeatTotals>;
  /** Old reports with no building. */
  unplaced: HeatTotals;
  /** Highest building / floor totals among places drawn on the model. */
  maxBuilding: number;
  maxFloor: number;
}

export const NO_REPORTS: HeatTotals = { total: 0, lost: 0, found: 0 };

export const floorKey = (buildingCode: string, level: number | null) => `${buildingCode}:${level ?? 'none'}`;

const bump = (map: Map<string, HeatTotals>, key: string, row: HeatRow) => {
  const totals = map.get(key) ?? { total: 0, lost: 0, found: 0 };
  totals.total += row.total;
  totals.lost += row.lost;
  totals.found += row.found;
  map.set(key, totals);
};

/** Rolls (building, floor, area) rows up into per-building, per-floor and per-area totals. */
export const buildHeatIndex = (rows: HeatRow[]): HeatIndex => {
  const index: HeatIndex = {
    buildings: new Map(),
    floors: new Map(),
    areas: new Map(),
    unplaced: { total: 0, lost: 0, found: 0 },
    maxBuilding: 0,
    maxFloor: 0,
  };
  for (const row of rows) {
    // Skips empty rows, and NaN totals from a malformed response.
    if (!(row.total > 0)) continue;
    if (row.buildingCode === null) {
      index.unplaced.total += row.total;
      index.unplaced.lost += row.lost;
      index.unplaced.found += row.found;
      continue;
    }
    bump(index.buildings, row.buildingCode, row);
    bump(index.floors, floorKey(row.buildingCode, row.floorLevel), row);
    if (row.areaId) bump(index.areas, row.areaId, row);
  }
  for (const [code, totals] of index.buildings) {
    if (code !== UNPLACED_CODE) index.maxBuilding = Math.max(index.maxBuilding, totals.total);
  }
  for (const [key, totals] of index.floors) {
    if (!key.startsWith(`${UNPLACED_CODE}:`)) index.maxFloor = Math.max(index.maxFloor, totals.total);
  }
  return index;
};

/** A lone report should not look like an emergency: the scale never tops out below this. */
const MIN_SCALE_MAX = 4;

export const scaleMax = (max: number) => Math.max(MIN_SCALE_MAX, Number.isFinite(max) ? max : 0);

/** 0 for no reports, up to 1 at the top of the scale. */
export const heatShare = (count: number, max: number) => (count > 0 ? Math.min(1, count / scaleMax(max)) : 0);

/** Cool to hot. One sequential ramp, used in both themes. */
export const HEAT_STOPS = ['#f2d27a', '#eb9a45', '#d95f3a', '#a8242c'] as const;
export const NEUTRAL = { light: '#d5dbd2', dark: '#3a4a40' } as const;

const channel = (hex: string, index: number) => parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16);

const mix = (from: string, to: string, amount: number) =>
  `#${[0, 1, 2]
    .map((index) =>
      Math.round(channel(from, index) + (channel(to, index) - channel(from, index)) * amount)
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`;

/** The colour for a place with `count` reports when the busiest place has `max`. */
export const heatColor = (count: number, max: number, theme: 'light' | 'dark' = 'light'): string => {
  const share = heatShare(count, max);
  if (share === 0) return NEUTRAL[theme];
  const position = share * (HEAT_STOPS.length - 1);
  const lower = Math.min(Math.floor(position), HEAT_STOPS.length - 2);
  return mix(HEAT_STOPS[lower], HEAT_STOPS[lower + 1], position - lower);
};
