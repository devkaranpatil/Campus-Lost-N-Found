import { areaOptions } from '../../campus/selection';
import type { Building, PlaceValue } from '../../types/campus';

interface LocationPickerProps {
  buildings: Building[];
  value: PlaceValue;
  onChange: (value: PlaceValue) => void;
  /** For the question: "Where was it lost?" */
  verb: 'lost' | 'found';
  /** False while an existing report's place is untouched, so old reports can stay unplaced. */
  required: boolean;
  disabled?: boolean;
}

/**
 * Building, then floor, then an optional area. Renders one `.form-field` per
 * select so it slots into the report form's grid. Outdoor places have no
 * floor; a single-floor building picks its floor automatically.
 */
const LocationPicker = ({ buildings, value, onChange, verb, required, disabled = false }: LocationPickerProps) => {
  const building = buildings.find((candidate) => candidate.code === value.buildingCode);
  const floor = building?.floors.find((candidate) => candidate.level === value.floorLevel);
  const areas = areaOptions(floor, value.areaId);
  const ofKind = (kind: Building['kind']) => buildings.filter((candidate) => candidate.kind === kind);

  const chooseBuilding = (code: string) => {
    const next = buildings.find((candidate) => candidate.code === code);
    onChange({ buildingCode: code, floorLevel: next?.floors.length === 1 ? next.floors[0].level : null, areaId: null });
  };

  return (
    <>
      <div className="form-field">
        <label htmlFor="building">Where was it {verb}?</label>
        <select id="building" required={required} disabled={disabled} value={value.buildingCode} onChange={(event) => chooseBuilding(event.target.value)}>
          <option value="">{disabled ? 'Loading places…' : 'Choose a building or place'}</option>
          <optgroup label="Buildings">
            {ofKind('building').map((candidate) => <option key={candidate.code} value={candidate.code}>{candidate.name}</option>)}
          </optgroup>
          <optgroup label="Outdoors">
            {ofKind('outdoor').map((candidate) => <option key={candidate.code} value={candidate.code}>{candidate.name}</option>)}
          </optgroup>
          {ofKind('unplaced').map((candidate) => <option key={candidate.code} value={candidate.code}>{candidate.name}</option>)}
        </select>
      </div>

      {building && building.floors.length > 0 && (
        <div className="form-field">
          <label htmlFor="floor">Which floor?</label>
          <select
            id="floor"
            required={required}
            value={value.floorLevel === null ? '' : String(value.floorLevel)}
            onChange={(event) => onChange({ ...value, floorLevel: event.target.value === '' ? null : Number(event.target.value), areaId: null })}
          >
            <option value="">Choose a floor</option>
            {building.floors.map((candidate) => (
              <option key={candidate.level} value={candidate.level}>
                {candidate.label}{candidate.departments ? ` (${candidate.departments})` : ''}
              </option>
            ))}
          </select>
        </div>
      )}

      {floor && areas.length > 0 && (
        <div className="form-field">
          <label htmlFor="area">Exact spot (optional)</label>
          <select id="area" value={value.areaId ?? ''} onChange={(event) => onChange({ ...value, areaId: event.target.value || null })}>
            <option value="">Not sure / anywhere on this floor</option>
            {areas.map((area) => <option key={area.id} value={area.id}>{area.name}{area.active ? '' : ' (retired)'}</option>)}
          </select>
        </div>
      )}
    </>
  );
};

export default LocationPicker;
