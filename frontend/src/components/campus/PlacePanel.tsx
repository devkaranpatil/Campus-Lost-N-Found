import { useState } from 'react';
import { getDeskItems, ITEMS_PER_PAGE } from '../../api/desk';
import type { HeatIndex } from '../../campus/heat';
import { reportCount, selectionTitle, selectionToFilter, selectionTotals } from '../../campus/selection';
import { formatDate } from '../../custody/format';
import { itemState } from '../../custody/states';
import { useLoad } from '../../hooks/useLoad';
import type { Building, PlaceSelection } from '../../types/campus';
import LoadState from '../common/LoadState';
import Pager from '../common/Pager';
import StateBadge from '../common/StateBadge';

interface PlacePanelProps {
  selection: PlaceSelection;
  buildings: Building[];
  index: HeatIndex;
  /** The period the heat was loaded with, so this list agrees with the colours. */
  since?: string;
  /** False when only lost requests are counted. Those are private, so they are never listed here. */
  showItems: boolean;
}

/** Counts and items at the selected place. Renders nothing while the whole campus is selected. */
const PlacePanel = ({ selection, buildings, index, since, showItems }: PlacePanelProps) => {
  const place = selectionToFilter(selection);
  const key = JSON.stringify([place, since, showItems]);
  const [paged, setPaged] = useState({ key, page: 1 });
  const page = paged.key === key ? paged.page : 1;
  const { data, error, loading, reload } = useLoad(
    async () => (place && !place.unplaced && showItems ? getDeskItems({ place, since, page }) : { items: [], total: 0 }), `${key}|${page}`
  );
  if (!place) return null;
  const totals = selectionTotals(selection, index);

  return (
    <section aria-label="At this place" className="mt-5 rounded-lg border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold text-slate-950">{selectionTitle(selection, buildings)}</h3>
        <p className="text-sm text-slate-500">{reportCount(totals.total)} · {totals.lost} lost · {totals.found} found</p>
      </div>
      <div className="mt-4">
        <LoadState loading={loading} error={error} onRetry={() => void reload()}>
          {data?.items.length ? (
            <ul className="divide-y divide-slate-100">
              {data.items.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                  <strong className="text-slate-950">{item.tag} · {item.title}</strong>
                  <span className="text-slate-500">{item.location} · {formatDate(item.received_at)}</span>
                  <span className="ml-auto"><StateBadge {...itemState(item.state)} /></span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-slate-500">{showItems ? 'No items were found here in this period.' : 'Lost requests are private, so only their number is shown.'}</p>}
          <Pager page={page} pages={Math.ceil((data?.total ?? 0) / ITEMS_PER_PAGE)} onChange={(next) => setPaged({ key, page: next })} />
        </LoadState>
      </div>
    </section>
  );
};

export default PlacePanel;
