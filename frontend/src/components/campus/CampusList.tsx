import { NO_REPORTS, floorKey, heatColor, type HeatIndex } from '../../campus/heat';
import { reportCount, selectedBuildingCode } from '../../campus/selection';
import { useTheme } from '../../hooks/useTheme';
import { UNPLACED_CODE, type Building, type PlaceSelection } from '../../types/campus';

interface CampusListProps {
  buildings: Building[];
  index: HeatIndex;
  selection: PlaceSelection;
  onSelect: (selection: PlaceSelection) => void;
}

interface RowProps {
  label: string;
  sub?: string;
  count: number;
  /** Heat swatch. Omitted for rows that are not on the model. */
  colour?: string;
  active: boolean;
  expanded?: boolean;
  onClick: () => void;
}

const Row = ({ label, sub, count, colour, active, expanded, onClick }: RowProps) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={`${label}, ${reportCount(count)}`}
    aria-expanded={expanded}
    aria-current={active ? 'true' : undefined}
    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition ${active ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
  >
    {colour && <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-sm ring-1 ring-black/10" style={{ background: colour }} />}
    <span className="min-w-0">
      <span className="block truncate">{label}</span>
      {sub && <span className="block truncate text-xs opacity-70">{sub}</span>}
    </span>
    <span className="ml-auto shrink-0 text-xs font-semibold tabular-nums">{count}</span>
  </button>
);

/**
 * Every campus place with its report count: building, then floor, then the
 * areas that have reports. The keyboard and screen-reader equivalent of the
 * 3D model, and what the browser tests drive.
 */
const CampusList = ({ buildings, index, selection, onSelect }: CampusListProps) => {
  const { theme } = useTheme();
  const openCode = selectedBuildingCode(selection);
  const drawn = buildings.filter((building) => building.kind !== 'unplaced');
  const notSure = index.buildings.get(UNPLACED_CODE) ?? NO_REPORTS;

  return (
    <nav aria-label="Campus places" className="rounded-lg border border-slate-200 bg-white p-2">
      <ul className="space-y-1">
        {drawn.map((building) => {
          const totals = index.buildings.get(building.code) ?? NO_REPORTS;
          const open = openCode === building.code;
          const noFloor = index.floors.get(floorKey(building.code, null));
          const hasFloors = building.floors.length > 0;
          return (
            <li key={building.code}>
              <Row
                label={building.name}
                count={totals.total}
                colour={heatColor(totals.total, index.maxBuilding, theme)}
                active={open && selection.kind === 'building'}
                expanded={hasFloors ? open : undefined}
                onClick={() =>
                  onSelect(open && selection.kind === 'building' ? { kind: 'campus' } : { kind: 'building', buildingCode: building.code })
                }
              />
              {open && hasFloors && (
                <ul className="ml-4 mt-1 space-y-1 border-l border-slate-200 pl-2">
                  {[...building.floors].reverse().map((floor) => {
                    const floorTotals = index.floors.get(floorKey(building.code, floor.level)) ?? NO_REPORTS;
                    const floorOpen = (selection.kind === 'floor' || selection.kind === 'area') && selection.floorLevel === floor.level;
                    const busyAreas = floor.areas.filter((area) => index.areas.has(area.id));
                    return (
                      <li key={floor.level}>
                        <Row
                          label={floor.label}
                          sub={floor.departments || undefined}
                          count={floorTotals.total}
                          colour={heatColor(floorTotals.total, index.maxFloor, theme)}
                          active={floorOpen && selection.kind === 'floor'}
                          expanded={busyAreas.length > 0 ? floorOpen : undefined}
                          onClick={() => onSelect({ kind: 'floor', buildingCode: building.code, floorLevel: floor.level })}
                        />
                        {floorOpen && busyAreas.length > 0 && (
                          <ul className="ml-4 mt-1 space-y-1 border-l border-slate-200 pl-2">
                            {busyAreas.map((area) => (
                              <li key={area.id}>
                                <Row
                                  label={area.name}
                                  count={index.areas.get(area.id)!.total}
                                  active={selection.kind === 'area' && selection.areaId === area.id}
                                  onClick={() => onSelect({ kind: 'area', buildingCode: building.code, floorLevel: floor.level, areaId: area.id })}
                                />
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                  {noFloor && (
                    <li>
                      <Row
                        label="Floor not recorded"
                        sub="Reports from before floors were recorded"
                        count={noFloor.total}
                        active={selection.kind === 'floor' && selection.floorLevel === null}
                        onClick={() => onSelect({ kind: 'floor', buildingCode: building.code, floorLevel: null })}
                      />
                    </li>
                  )}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {(notSure.total > 0 || index.unplaced.total > 0) && (
        <div className="mt-2 border-t border-slate-200 pt-2">
          <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Not on the model</p>
          <ul className="space-y-1">
            {notSure.total > 0 && (
              <li>
                <Row
                  label="Not sure / somewhere else"
                  count={notSure.total}
                  active={selection.kind === 'building' && selection.buildingCode === UNPLACED_CODE}
                  onClick={() => onSelect({ kind: 'building', buildingCode: UNPLACED_CODE })}
                />
              </li>
            )}
            {index.unplaced.total > 0 && (
              <li>
                <Row
                  label="Old reports not placed yet"
                  count={index.unplaced.total}
                  active={selection.kind === 'unplaced'}
                  onClick={() => onSelect({ kind: 'unplaced' })}
                />
              </li>
            )}
          </ul>
        </div>
      )}
    </nav>
  );
};

export default CampusList;
