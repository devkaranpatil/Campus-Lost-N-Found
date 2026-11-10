import { ApiError, check, supabase } from './supabase';
import { assembleStructure, toHeatRow, type AreaRow, type BuildingRow, type FloorRow, type HeatDbRow } from '../campus/structure';
import type { Building, HeatRow } from '../types/campus';
import type { ItemStatus } from '../types/item';

let structure: Promise<Building[]> | null = null;

/** Buildings, floors and areas. Fetched once per page load; pass `fresh` after editing areas. */
export const getCampusStructureRequest = (fresh = false): Promise<Building[]> => {
  if (!structure || fresh) {
    structure = Promise.all([
      supabase.from('buildings').select('code, name, kind, sort'),
      supabase.from('floors').select('building_code, level, label, departments'),
      supabase.from('areas').select('id, building_code, level, name, active'),
    ])
      .then(([buildings, floors, areas]) =>
        assembleStructure(check(buildings) as BuildingRow[], check(floors) as FloorRow[], check(areas) as AreaRow[])
      )
      .catch((error: unknown) => {
        structure = null; // let the next call try again
        throw error;
      });
  }
  return structure;
};

export interface HeatParams {
  type?: 'LOST' | 'FOUND' | '';
  /** 'ALL' includes closed reports. Defaults to OPEN. */
  status?: ItemStatus | 'ALL';
  /** Only reports created in the last N days. 0 or undefined means all time. */
  days?: number;
}

/** Report counts per (building, floor, area), for the campus model. */
export const getCampusHeatRequest = async (params: HeatParams = {}): Promise<HeatRow[]> => {
  const rows = check(
    await supabase.rpc('campus_heat', {
      report_type: params.type || null,
      status_filter: params.status ?? 'OPEN',
      days: params.days || null,
    })
  ) as HeatDbRow[];
  return rows.map(toHeatRow);
};

type WriteResult = { data: unknown; error: { message: string; code?: string } | null };

const areaWrite = (result: WriteResult) => {
  if (result.error?.code === '23505') throw new ApiError('That area already exists on this floor');
  check(result);
};

// Guards only (enforced by the database).
export const addAreaRequest = async (buildingCode: string, level: number, name: string): Promise<void> =>
  areaWrite(await supabase.from('areas').insert({ building_code: buildingCode, level, name }));

export const renameAreaRequest = async (id: string, name: string): Promise<void> =>
  areaWrite(await supabase.from('areas').update({ name }).eq('id', id));

export const setAreaActiveRequest = async (id: string, active: boolean): Promise<void> =>
  areaWrite(await supabase.from('areas').update({ active }).eq('id', id));
