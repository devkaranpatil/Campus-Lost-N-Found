import type { Building, HeatRow, PlaceKind } from '../types/campus';

// Rows as stored (snake_case).
export interface BuildingRow {
  code: string;
  name: string;
  kind: PlaceKind;
  sort: number;
}

export interface FloorRow {
  building_code: string;
  level: number;
  label: string;
  departments: string;
}

export interface AreaRow {
  id: string;
  building_code: string;
  level: number;
  name: string;
  active: boolean;
}

export interface HeatDbRow {
  building_code: string | null;
  floor_level: number | null;
  area_id: string | null;
  total: number | string;
  lost: number | string;
  found: number | string;
}

/** Nests floors under buildings and areas under floors. */
export const assembleStructure = (buildings: BuildingRow[], floors: FloorRow[], areas: AreaRow[]): Building[] =>
  [...buildings]
    .sort((a, b) => a.sort - b.sort)
    .map((building) => ({
      code: building.code,
      name: building.name,
      kind: building.kind,
      floors: floors
        .filter((floor) => floor.building_code === building.code)
        .sort((a, b) => a.level - b.level)
        .map((floor) => ({
          level: floor.level,
          label: floor.label,
          departments: floor.departments,
          areas: areas
            .filter((area) => area.building_code === building.code && area.level === floor.level)
            .sort((a, b) => a.name.localeCompare(b.name))
            .map(({ id, name, active }) => ({ id, name, active })),
        })),
    }));

export const toHeatRow = (row: HeatDbRow): HeatRow => ({
  buildingCode: row.building_code,
  floorLevel: row.floor_level,
  areaId: row.area_id,
  total: Number(row.total),
  lost: Number(row.lost),
  found: Number(row.found),
});
