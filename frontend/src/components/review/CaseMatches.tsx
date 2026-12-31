import { itemState } from '../../custody/states';
import type { Case, CaseMatch } from '../../types/custody';
import Button from '../common/Button';
import PrivatePhotos from '../common/PrivatePhotos';
import StateBadge from '../common/StateBadge';

interface CaseMatchesProps {
  data: Case;
  selected: string | null;
  /** Leave out when this reader can't choose an item now. */
  onSelect?: (itemId: string) => void;
  onRuleOut?: (match: CaseMatch) => void;
}

/** Items that may be the student's, with what the desk recorded about each. */
const CaseMatches = ({ data, selected, onSelect, onRuleOut }: CaseMatchesProps) => {
  if (data.matches.length === 0) return <p className="text-sm text-slate-600">No item is linked to this request yet.</p>;
  return (
    <ul className="space-y-4">
      {data.matches.map((match) => {
        const { item } = match;
        const out = match.state === 'RULED_OUT';
        return (
          <li key={item.id} className={`rounded-lg border p-4 ${selected === item.id ? 'border-slate-900' : 'border-slate-200'} ${out ? 'opacity-70' : ''}`} data-testid={`match-${item.tag}`}>
            <div className="flex flex-wrap items-center gap-2">
              <strong className="break-words text-slate-950">{item.tag} · {item.title}</strong>
              <StateBadge {...itemState(item.state)} />
              {item.high_value && <span className="status-badge status-badge--lost">High value</span>}
              {out && <span className="status-badge status-badge--returned">Ruled out</span>}
            </div>
            {match.finder_is_student && <p className="mt-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">This student handed this item in. Ask why they are now claiming it.</p>}
            <div className="mt-3"><PrivatePhotos photos={match.photos} alt={item.title} /></div>
            <dl className="mt-3 space-y-2 text-sm text-slate-700">
              <div className="marks"><dt className="font-semibold">Marks only the owner would know</dt><dd className="whitespace-pre-wrap break-words">{match.marks || 'None recorded'}</dd></div>
              <div><dt className="font-semibold">Recorded at the desk</dt><dd className="whitespace-pre-wrap break-words">{match.description}</dd></div>
              <div><dt className="font-semibold">Found</dt><dd>{item.category} · {item.location}</dd></div>
              <div><dt className="font-semibold">How it was linked</dt><dd>{match.source === 'STAFF' ? 'By an admin' : `Automatic, ${(match.strength ?? 0) >= 0.95 ? 'a strong' : 'a possible'} match by description, place and date`}</dd></div>
            </dl>
            {(onSelect || onRuleOut) && !out && (
              <div className="mt-3 flex flex-wrap gap-2">
                {onSelect && item.state === 'HELD' && (
                  <Button type="button" variant={selected === item.id ? 'primary' : 'secondary'} aria-pressed={selected === item.id} onClick={() => onSelect(item.id)}>
                    {selected === item.id ? 'Selected item' : 'This is the item'}
                  </Button>
                )}
                {onRuleOut && <Button type="button" variant="quiet" onClick={() => onRuleOut(match)}>Rule out</Button>}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
};

export default CaseMatches;
