import { useEffect, useRef, useState, type ReactNode } from 'react';
import { getDeskItems, getItemsWaitingForMatch, ITEMS_PER_PAGE, matchWaitingItems } from '../../api/desk';
import { formatDate, formatDateTime } from '../../custody/format';
import { ITEM_STATES, itemState, type ItemState } from '../../custody/states';
import { useLoad } from '../../hooks/useLoad';
import type { DeskItemWithDetails } from '../../types/custody';
import EmptyState from '../common/EmptyState';
import HighValueTag from '../common/HighValueTag';
import Icon from '../common/Icon';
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
          <select aria-label="Which items" className="form-control basis-60 max-[600px]:grow" value={filter} onChange={(event) => { setFilter(event.target.value as typeof filter); setPage(1); }}>
            <option value="AT_DESK">Everything at the desk</option>
            {states.map((state) => <option key={state} value={state}>{itemState(state).label}</option>)}
          </select>
        )}
      </div>
      <LoadState loading={loading} error={error} onRetry={() => void reload()}>
        {data?.items.length ? (
          <div className="list-panel">
            <div className="record-head record--item" aria-hidden="true"><span /><span>Item</span><span>Found at</span><span>Received</span><span>Status</span></div>
            <ul>
              {data.items.map((item) => (
                <li key={item.id} className="text-sm" data-testid={`item-${item.tag}`}>
                  <details className="record">
                    <summary className="record-row record--item">
                      <PrivatePhotos thumbnail photos={item.photos.map((photo) => ({ bucket: photo.bucket, path: photo.storage_path }))} alt="" />
                      <span className="record-main">
                        <strong>{item.title}</strong>
                        <span className="record-sub">Tag {item.tag}, {item.category}{item.high_value && <HighValueTag />}</span>
                      </span>
                      <span className="record-cell">{item.location}</span>
                      <span className="record-cell">{formatDateTime(item.received_at)}</span>
                      <span className="record-state">
                        <StateBadge {...itemState(item.state)} />
                        {data.waiting.has(item.id) && <small title="It will be compared with requests at the next try">Not matched yet</small>}
                      </span>
                      <Icon name="chevron-down" size={18} className="record-chevron" />
                    </summary>
                    <div className="record-more">
                      <dl className="record-facts">
                        <div><dt>Description</dt><dd className="whitespace-pre-wrap">{item.details?.description || 'None recorded'}</dd></div>
                        <div><dt>Marks only the owner would know</dt><dd className="whitespace-pre-wrap">{item.details?.marks || 'None recorded'}</dd></div>
                        <div><dt>Logged by</dt><dd>{item.logged_by_name}{item.moved_from && item.logged_by_name !== 'the old app' ? ', moved from the old app' : ''}</dd></div>
                        {item.receipt?.finder_name && <div><dt>Handed in by</dt><dd>{item.receipt.finder_name}{item.receipt.finder_contact ? `, ${item.receipt.finder_contact}` : ''}</dd></div>}
                        <div><dt>Release</dt><dd>{item.high_value ? 'An admin and the principal must both approve' : 'An admin can approve'}</dd></div>
                        {item.returned_at && <div><dt>Given to</dt><dd>{item.collector_name} ({item.collector_roll}) on {formatDate(item.returned_at)}</dd></div>}
                      </dl>
                      {actions && <div className="record-actions">{actions(item, () => void reload())}</div>}
                    </div>
                  </details>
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
