export type PlaceKind = 'building' | 'outdoor' | 'unplaced';

/** "Not sure / somewhere else": a valid choice on a report that is not drawn on the model. */
export const UNPLACED_CODE = 'OTHER';

export interface Area {
  id: string;
  name: string;
  /** Retired areas stay on old reports but can't be chosen for new ones. */
  active: boolean;
}

export interface Floor {
  /** -1 basement, 0 ground, 1 first... */
  level: number;
  label: string;
  departments: string;
  areas: Area[];
}

export interface Building {
  code: string;
  name: string;
  kind: PlaceKind;
  /** Lowest level first. Empty for outdoor places. */
  floors: Floor[];
}

/** Reports at one (building, floor, area). A null building is an old report nobody has placed. */
export interface HeatRow {
  buildingCode: string | null;
  floorLevel: number | null;
  areaId: string | null;
  total: number;
  lost: number;
  found: number;
}

/** What is selected in the campus explorer. A null floor level means "floor not recorded". */
export type PlaceSelection =
  | { kind: 'campus' }
  | { kind: 'building'; buildingCode: string }
  | { kind: 'floor'; buildingCode: string; floorLevel: number | null }
  | { kind: 'area'; buildingCode: string; floorLevel: number; areaId: string }
  | { kind: 'unplaced' };

/** Place conditions for a report query. `floorLevel: null` means "no floor recorded". */
export interface PlaceFilter {
  buildingCode?: string;
  floorLevel?: number | null;
  areaId?: string;
  /** Old reports with no building. */
  unplaced?: boolean;
}

/** The place fields of the report form. An empty buildingCode means nothing chosen yet. */
export interface PlaceValue {
  buildingCode: string;
  floorLevel: number | null;
  areaId: string | null;
}

export const EMPTY_PLACE: PlaceValue = { buildingCode: '', floorLevel: null, areaId: null };
