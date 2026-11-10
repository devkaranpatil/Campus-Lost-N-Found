import { describe, expect, it } from 'vitest';
import type { Building, PlaceValue } from '../types/campus';
import { buildHeatIndex } from './heat';
import {
  areaOptions,
  buildingOfLabel,
  placeForSave,
  reportCount,
  resolveAreaId,
  samePlace,
  selectedBuildingCode,
  selectionTitle,
  selectionToFilter,
  selectionTotals,
} from './selection';

const buildings: Building[] = [
  {
    code: 'A2', name: 'A2 building', kind: 'building',
    floors: [
      { level: 0, label: 'Ground floor', departments: 'E&TC', areas: [] },
      {
        level: 1, label: '1st floor', departments: 'Library, Reading hall',
        areas: [
          { id: 'lib', name: 'Library', active: true },
          { id: 'old', name: 'Old store room', active: false },
        ],
      },
    ],
  },
  { code: 'LAWN', name: 'Lawn', kind: 'outdoor', floors: [] },
];

describe('selection', () => {
  it('turns a selection into report filters', () => {
    expect(selectionToFilter({ kind: 'campus' })).toBeNull();
    expect(selectionToFilter({ kind: 'unplaced' })).toEqual({ unplaced: true });
    expect(selectionToFilter({ kind: 'building', buildingCode: 'A2' })).toEqual({ buildingCode: 'A2' });
    expect(selectionToFilter({ kind: 'floor', buildingCode: 'A2', floorLevel: 1 })).toEqual({ buildingCode: 'A2', floorLevel: 1 });
    expect(selectionToFilter({ kind: 'floor', buildingCode: 'CANTEEN', floorLevel: null })).toEqual({ buildingCode: 'CANTEEN', floorLevel: null });
    expect(selectionToFilter({ kind: 'area', buildingCode: 'A2', floorLevel: 1, areaId: 'lib' })).toEqual({ buildingCode: 'A2', floorLevel: 1, areaId: 'lib' });
  });

  it('names a selection', () => {
    expect(selectionTitle({ kind: 'building', buildingCode: 'LAWN' }, buildings)).toBe('Lawn');
    expect(selectionTitle({ kind: 'floor', buildingCode: 'A2', floorLevel: 1 }, buildings)).toBe('A2 building · 1st floor');
    expect(selectionTitle({ kind: 'floor', buildingCode: 'A2', floorLevel: null }, buildings)).toBe('A2 building · Floor not recorded');
    expect(selectionTitle({ kind: 'area', buildingCode: 'A2', floorLevel: 1, areaId: 'lib' }, buildings)).toBe('A2 building · 1st floor · Library');
    expect(selectionTitle({ kind: 'unplaced' }, buildings)).toBe('Not placed on the model');
    expect(selectionTitle({ kind: 'building', buildingCode: 'GONE' }, buildings)).toBe('GONE');
  });

  it('finds the totals for a selection, zero when there are none', () => {
    const index = buildHeatIndex([{ buildingCode: 'A2', floorLevel: 1, areaId: 'lib', total: 3, lost: 1, found: 2 }]);
    expect(selectionTotals({ kind: 'building', buildingCode: 'A2' }, index).total).toBe(3);
    expect(selectionTotals({ kind: 'area', buildingCode: 'A2', floorLevel: 1, areaId: 'lib' }, index).found).toBe(2);
    expect(selectionTotals({ kind: 'floor', buildingCode: 'A2', floorLevel: 0 }, index)).toEqual({ total: 0, lost: 0, found: 0 });
    expect(selectionTotals({ kind: 'unplaced' }, index).total).toBe(0);
  });

  it('knows which building is open', () => {
    expect(selectedBuildingCode({ kind: 'campus' })).toBeNull();
    expect(selectedBuildingCode({ kind: 'unplaced' })).toBeNull();
    expect(selectedBuildingCode({ kind: 'area', buildingCode: 'A2', floorLevel: 1, areaId: 'lib' })).toBe('A2');
  });
});

describe('report form helpers', () => {
  const library: PlaceValue = { buildingCode: 'A2', floorLevel: 1, areaId: 'lib' };

  it('sends a place for a new report, and for an edited place', () => {
    expect(placeForSave(library)).toEqual(library);
    expect(placeForSave({ ...library, areaId: null }, library)).toEqual({ ...library, areaId: null });
  });

  it('sends nothing when an existing report keeps its place, including an old unplaced one', () => {
    expect(placeForSave({ ...library }, library)).toBeUndefined();
    const unplaced: PlaceValue = { buildingCode: '', floorLevel: null, areaId: null };
    expect(placeForSave({ ...unplaced }, unplaced)).toBeUndefined();
    expect(samePlace(library, { ...library, floorLevel: 0 })).toBe(false);
  });

  it('offers active areas, plus a retired one only if the report already has it', () => {
    const floor = buildings[0].floors[1];
    expect(areaOptions(floor, null).map((area) => area.id)).toEqual(['lib']);
    expect(areaOptions(floor, 'old').map((area) => area.id)).toEqual(['lib', 'old']);
    expect(areaOptions(undefined, null)).toEqual([]);
  });

  it('resolves an area name from the chat helper to its id', () => {
    expect(resolveAreaId(buildings, 'A2', 1, 'library')).toBe('lib');
    expect(resolveAreaId(buildings, 'A2', 1, 'Old store room')).toBeNull();
    expect(resolveAreaId(buildings, 'A2', 0, 'Library')).toBeNull();
    expect(resolveAreaId(buildings, 'A2', 1, undefined)).toBeNull();
  });

  it('formats counts and reads the building from a label', () => {
    expect(reportCount(1)).toBe('1 report');
    expect(reportCount(0)).toBe('0 reports');
    expect(buildingOfLabel('A2 building, 1st floor, Library')).toBe('A2 building');
    expect(buildingOfLabel('Hostel')).toBe('Hostel');
  });
});
