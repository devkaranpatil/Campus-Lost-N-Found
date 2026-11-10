import { describe, expect, it } from 'vitest';
import { assembleStructure, toHeatRow } from './structure';

describe('assembleStructure', () => {
  const buildings = assembleStructure(
    [
      { code: 'LAWN', name: 'Lawn', kind: 'outdoor', sort: 120 },
      { code: 'A2', name: 'A2 building', kind: 'building', sort: 20 },
    ],
    [
      { building_code: 'A2', level: 1, label: '1st floor', departments: 'Library, Reading hall' },
      { building_code: 'A2', level: 0, label: 'Ground floor', departments: 'E&TC' },
    ],
    [
      { id: 'b', building_code: 'A2', level: 1, name: 'Reading hall', active: true },
      { id: 'a', building_code: 'A2', level: 1, name: 'Library', active: true },
      { id: 'c', building_code: 'A2', level: 0, name: 'Corridor', active: false },
    ]
  );

  it('orders buildings by sort and floors from the lowest level', () => {
    expect(buildings.map((building) => building.code)).toEqual(['A2', 'LAWN']);
    expect(buildings[0].floors.map((floor) => floor.level)).toEqual([0, 1]);
    expect(buildings[1].floors).toEqual([]);
  });

  it('puts each area on its floor, by name', () => {
    expect(buildings[0].floors[1].areas).toEqual([
      { id: 'a', name: 'Library', active: true },
      { id: 'b', name: 'Reading hall', active: true },
    ]);
    expect(buildings[0].floors[0].areas).toEqual([{ id: 'c', name: 'Corridor', active: false }]);
  });
});

describe('toHeatRow', () => {
  it('converts database counts, which may arrive as strings', () => {
    expect(toHeatRow({ building_code: 'A2', floor_level: 1, area_id: null, total: '3', lost: '1', found: '2' })).toEqual({
      buildingCode: 'A2', floorLevel: 1, areaId: null, total: 3, lost: 1, found: 2,
    });
  });
});
