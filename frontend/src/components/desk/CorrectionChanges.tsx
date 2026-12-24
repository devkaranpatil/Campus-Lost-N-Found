import { useCampusStructure } from '../../hooks/useCampusStructure';
import { selectionTitle } from '../../campus/selection';
import type { Correction } from '../../types/custody';

/** What a correction changes, old beside new. */
const CorrectionChanges = ({ correction }: { correction: Correction }) => {
  const { buildings } = useCampusStructure();
  const { changes, item } = correction;
  const decided = correction.status !== 'PENDING';
  const place = (code: string, level: number | null, area: string | null) =>
    selectionTitle(area !== null && level !== null ? { kind: 'area', buildingCode: code, floorLevel: level, areaId: area }
      : level !== null ? { kind: 'floor', buildingCode: code, floorLevel: level } : { kind: 'building', buildingCode: code }, buildings);
  const rows: [string, string | undefined, string][] = [];
  if (changes.title !== undefined) rows.push(['Title', item?.title, changes.title]);
  if (changes.category !== undefined) rows.push(['Category', item?.category, changes.category]);
  if (changes.description !== undefined) rows.push(['Description', item?.details?.description, changes.description]);
  if (changes.marks !== undefined) rows.push(['Marks', item?.details?.marks, changes.marks]);
  if (item && (changes.building_code !== undefined || changes.floor_level !== undefined || changes.area_id !== undefined)) {
    const next = { ...item, ...changes };
    rows.push(['Place found', item.location, place(next.building_code ?? '', next.floor_level, next.area_id)]);
  }
  return (
    <dl className="space-y-2 text-sm">
      {rows.map(([label, before, after]) => (
        <div key={label}>
          <dt className="font-semibold text-slate-700">{label}</dt>
          {/* Once decided, the item no longer shows the old value. */}
          {!decided && <dd className="break-words text-slate-500 line-through">{before || 'Empty'}</dd>}
          <dd className="break-words text-slate-900">{after || 'Empty'}</dd>
        </div>
      ))}
    </dl>
  );
};

export default CorrectionChanges;
