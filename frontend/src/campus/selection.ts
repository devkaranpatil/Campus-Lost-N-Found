import type { Area, Building, Floor, PlaceFilter, PlaceSelection, PlaceValue } from '../types/campus';
import { NO_REPORTS, floorKey, type HeatIndex, type HeatTotals } from './heat';

export const reportCount = (count: number) => `${count} ${count === 1 ? 'report' : 'reports'}`;

/** The building a selection is inside, or null for the whole campus / unplaced reports. */
export const selectedBuildingCode = (selection: PlaceSelection): string | null =>
  selection.kind === 'campus' || selection.kind === 'unplaced' ? null : selection.buildingCode;

/** The report filters for a selection. Null for the whole campus (nothing to list). */
export const selectionToFilter = (selection: PlaceSelection): PlaceFilter | null => {
  switch (selection.kind) {
    case 'campus':
      return null;
    case 'unplaced':
      return { unplaced: true };
    case 'building':
      return { buildingCode: selection.buildingCode };
    case 'floor':
      return { buildingCode: selection.buildingCode, floorLevel: selection.floorLevel };
    case 'area':
      return { buildingCode: selection.buildingCode, floorLevel: selection.floorLevel, areaId: selection.areaId };
  }
};

export const selectionTotals = (selection: PlaceSelection, index: HeatIndex): HeatTotals => {
  switch (selection.kind) {
    case 'campus':
      return NO_REPORTS;
    case 'unplaced':
      return index.unplaced;
    case 'building':
      return index.buildings.get(selection.buildingCode) ?? NO_REPORTS;
    case 'floor':
      return index.floors.get(floorKey(selection.buildingCode, selection.floorLevel)) ?? NO_REPORTS;
    case 'area':
      return index.areas.get(selection.areaId) ?? NO_REPORTS;
  }
};

/** "A2 building · 1st floor · Library". Falls back to codes if the structure doesn't know the place. */
export const selectionTitle = (selection: PlaceSelection, buildings: Building[]): string => {
  if (selection.kind === 'campus') return 'Campus';
  if (selection.kind === 'unplaced') return 'Not placed on the model';
  const building = buildings.find((candidate) => candidate.code === selection.buildingCode);
  const parts = [building?.name ?? selection.buildingCode];
  if (selection.kind === 'floor' || selection.kind === 'area') {
    const floor = building?.floors.find((candidate) => candidate.level === selection.floorLevel);
    parts.push(selection.floorLevel === null ? 'Floor not recorded' : floor?.label ?? `Level ${selection.floorLevel}`);
    if (selection.kind === 'area') parts.push(floor?.areas.find((area) => area.id === selection.areaId)?.name ?? 'Area');
  }
  return parts.join(' · ');
};

export const samePlace = (a: PlaceValue, b: PlaceValue) =>
  a.buildingCode === b.buildingCode && a.floorLevel === b.floorLevel && a.areaId === b.areaId;

/**
 * What the report form sends. Undefined when an existing report's place was
 * left alone, so old reports that were never placed can still be edited.
 */
export const placeForSave = (current: PlaceValue, initial?: PlaceValue): PlaceValue | undefined =>
  initial && samePlace(current, initial) ? undefined : current;

/** Areas to offer on a floor: active ones, plus a retired one the report already has. */
export const areaOptions = (floor: Floor | undefined, currentAreaId: string | null): Area[] =>
  (floor?.areas ?? []).filter((area) => area.active || area.id === currentAreaId);

/** The id of an active area by name (the chat helper speaks in names). */
export const resolveAreaId = (buildings: Building[], buildingCode: string, level: number | null, name?: string): string | null => {
  if (!name || level === null) return null;
  const floor = buildings.find((building) => building.code === buildingCode)?.floors.find((candidate) => candidate.level === level);
  return floor?.areas.find((area) => area.active && area.name.toLowerCase() === name.trim().toLowerCase())?.id ?? null;
};

/** The building part of a location label ("A2 building, 1st floor, Library" -> "A2 building"). */
export const buildingOfLabel = (label: string) => label.split(', ')[0];
