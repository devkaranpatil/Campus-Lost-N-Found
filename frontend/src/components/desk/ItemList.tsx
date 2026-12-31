import { useEffect, useRef, useState, type ReactNode } from 'react';
import { getDeskItems, getItemsWaitingForMatch, ITEMS_PER_PAGE, matchWaitingItems } from '../../api/desk';
import { formatDate, formatDateTime } from '../../custody/format';
import { ITEM_STATES, itemState, type ItemState } from '../../custody/states';
import { useLoad } from '../../hooks/useLoad';
import type { DeskItemWithDetails } from '../../types/custody';
import EmptyState from '../common/EmptyState';
import LoadState from '../common/LoadState';
import Pager from '../common/Pager';
import PrivatePhotos from '../common/PrivatePhotos';
import StateBadge from '../common/StateBadge';

const AT_DESK: ItemState[] = ['HELD', 'RESERVED', 'DISPOSAL_PROPOSED'];

interface ItemListProps {
  /** States offered in the filter. The first view shows everything still at the desk. */
  states?: readonly ItemState[];
  fixedStates?: ItemState[];
  actions?: (item: DeskItemWithDetails, reload: () => void) => ReactNode;
  emptyMessage?: string;
}

/** Items in the college's custody, for staff. */
const ItemList = ({ states = ITEM_STATES, fixedStates, actions, emptyMessage = 'Nothing here for this search.' }: ItemListProps) => {
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ItemState | 'AT_DESK'>('AT_DESK');
  const [page, setPage] = useState(1);
  const shown = fixedStates ?? (filter === 'AT_DESK' ? AT_DESK : [filter]);

  // Waits until typing pauses.
  useEffect(() => {
    const timer = window.setTimeout(() => { setSearch(typed); setPage(1); }, 300);
    return () => window.clearTimeout(timer);
  }, [typed]);

  const { data, error, loading, reload } = useLoad(async () => {
    const [items, waiting] = await Promise.all([getDeskItems({ states: shown, search, page }), getItemsWaitingForMatch()]);
    return { ...items, waiting };
  }, `${shown.join()}|${search}|${page}`);

  // Catches up on items that were logged while matching was down.
  const triedMatching = useRef(false);
  const anyWaiting = (data?.waiting.size ?? 0) > 0;
  useEffect(() => {
    if (!anyWaiting || triedMatching.current) return;
    triedMatching.current = true;
    void matchWaitingItems().then((read) => { if (read) void reload(); });
  }, [anyWaiting, reload]);

  return (
    <div>
      <div className="mb-5 flex flex-wrap gap-3">
        <input type="search" aria-label="Search by tag or title" placeholder="Tag or title" className="form-control min-w-0 flex-1 basis-48" value={typed} onChange={(event) => setTyped(event.target.value)} />
        {!fixedStates && (
          <select aria-label="Which items" className="form-control basis-60" value={filter} onChange={(event) => { setFilter(event.target.value as typeof filter); setPage(1); }}>
            <option value="AT_DESK">Everything at the desk</option>
            {states.map((state) => <option key={state} value={state}>{itemState(state).label}</option>)}
          </select>
        )}
      </div>
      <LoadState loading={loading} error={error} onRetry={() => void reload()}>
        {data?.items.length ? (
          <div className="list-panel">
            <div className="item-head" aria-hidden="true"><span>Photo</span><span>Item</span><span>Found</span><span>Received</span><span>Status</span></div>
            <ul>
              {data.items.map((item) => (
                <li key={item.id} className="item-row border-t border-slate-200 text-sm" data-testid={`item-${item.tag}`}>
                  <div className="item-photo"><PrivatePhotos thumbnail photos={item.photos.map((photo) => ({ bucket: photo.bucket, path: photo.storage_path }))} alt="" /></div>
                  <div className="min-w-0"><strong className="block break-words text-base text-slate-950">{item.title}</strong><span className="text-slate-600">Tag {item.tag}, {item.category}</span></div>
                  <span className="text-slate-600">{item.location}</span>
                  <span className="text-slate-600">{formatDateTime(item.received_at)}</span>
                  <div className="flex flex-wrap gap-1.5 max-[1099px]:col-start-2">
                    <StateBadge {...itemState(item.state)} />
                    {item.high_value && <span className="status-badge status-badge--lost">High value</span>}
                    {data.waiting.has(item.id) && <span className="status-badge status-badge--returned" title="It will be compared with requests at the next try">Not matched yet</span>}
                  </div>
                  <details className="item-more">
                    <summary className="cursor-pointer py-1 font-semibold text-slate-700">Details</summary>
                    <p className="mt-2 whitespace-pre-wrap break-words text-slate-700">{item.details?.description}</p>
                    {item.details?.marks && <p className="mt-2 whitespace-pre-wrap break-words text-slate-700"><strong>Marks:</strong> {item.details.marks}</p>}
                    <p className="mt-2 text-slate-600">Logged by {item.logged_by_name}{item.moved_from && item.logged_by_name !== 'the old app' ? ', moved from the old app' : ''}</p>
                    {item.receipt?.finder_name && <p className="mt-1 text-slate-600">Handed in by {item.receipt.finder_name}{item.receipt.finder_contact ? `, ${item.receipt.finder_contact}` : ''}</p>}
                    {item.returned_at && <p className="mt-1 text-slate-600">Given to {item.collector_name} ({item.collector_roll}) on {formatDate(item.returned_at)}</p>}
                  </details>
                  {actions && <div className="item-actions">{actions(item, () => void reload())}</div>}
                </li>
              ))}
            </ul>
          </div>
        ) : <EmptyState icon="box" title="No items" message={emptyMessage} />}
        <Pager page={page} pages={Math.ceil((data?.total ?? 0) / ITEMS_PER_PAGE)} onChange={setPage} />
      </LoadState>
    </div>
  );
};

export default ItemList;
