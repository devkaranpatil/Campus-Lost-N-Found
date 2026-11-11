import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { getItemsPageRequest } from '../../api/items';
import type { HeatIndex } from '../../campus/heat';
import { reportCount, selectionTitle, selectionToFilter, selectionTotals } from '../../campus/selection';
import type { Building, PlaceSelection } from '../../types/campus';
import type { Item, ItemFilters } from '../../types/item';
import { getErrorMessage } from '../../utils/getErrorMessage';
import Button from '../common/Button';
import ItemCard from '../items/ItemCard';
import StatusBadge from '../items/StatusBadge';

interface PlacePanelProps {
  mode: 'public' | 'guard';
  selection: PlaceSelection;
  buildings: Building[];
  index: HeatIndex;
  /** The filters the heat was loaded with, so this list agrees with the colours. */
  filters: Pick<ItemFilters, 'type' | 'status' | 'createdSince'>;
}

const PAGE_SIZE = 12;

/** The reports at the selected place. Renders nothing while the whole campus is selected. */
const PlacePanel = ({ mode, selection, buildings, index, filters }: PlacePanelProps) => {
  const [items, setItems] = useState<Item[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const place = selectionToFilter(selection);
  // One string that changes whenever the query does.
  const queryKey = JSON.stringify([place, filters.type, filters.status, filters.createdSince]);
  // The query currently shown, so a late "Load more" response for an old query can be ignored.
  const currentQuery = useRef(queryKey);

  useEffect(() => {
    currentQuery.current = queryKey;
    setLoadingMore(false);
    if (!place) return undefined;
    let cancelled = false;
    setLoading(true);
    setError('');
    getItemsPageRequest({ ...place, ...filters }, 1, PAGE_SIZE)
      .then((result) => {
        if (cancelled) return;
        setItems(result.items);
        setPage(1);
        setTotalPages(result.totalPages);
      })
      .catch((err) => {
        if (!cancelled) setError(getErrorMessage(err, 'Could not load the reports here'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // `place` and `filters` are covered by queryKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey, attempt]);

  if (!place) return null;

  const loadMore = async () => {
    const startedFor = queryKey;
    setLoadingMore(true);
    try {
      const result = await getItemsPageRequest({ ...place, ...filters }, page + 1, PAGE_SIZE);
      if (currentQuery.current !== startedFor) return;
      setItems((current) => [...current, ...result.items]);
      setPage(result.page);
      setTotalPages(result.totalPages);
    } catch (err) {
      if (currentQuery.current === startedFor) setError(getErrorMessage(err, 'Could not load more reports'));
    } finally {
      if (currentQuery.current === startedFor) setLoadingMore(false);
    }
  };

  const totals = selectionTotals(selection, index);

  return (
    <section aria-label="Reports at this place" className="mt-5 rounded-lg border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold text-slate-950">{selectionTitle(selection, buildings)}</h3>
        <p className="text-sm text-slate-500">
          {reportCount(totals.total)} · {totals.lost} lost · {totals.found} found
        </p>
      </div>

      {error ? (
        <div className="app-error mt-4 flex flex-wrap items-center justify-between gap-3" role="alert">
          <span>{error}</span>
          <Button variant="secondary" onClick={() => setAttempt((count) => count + 1)}>Try again</Button>
        </div>
      ) : loading ? (
        <div className="mt-4 h-24 animate-pulse rounded-lg bg-slate-100" aria-label="Loading reports" />
      ) : items.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">No reports here for the current filters.</p>
      ) : mode === 'public' ? (
        <div className="item-grid mt-4">
          {items.map((item) => <ItemCard key={item._id} item={item} />)}
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-slate-100">
          {items.map((item) => (
            <li key={item._id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
              <Link to={`/items/${item._id}`} className="font-semibold text-slate-950 hover:underline">{item.title}</Link>
              <span className="text-slate-500">{item.category} · {item.location}</span>
              <span className="ml-auto flex gap-2">
                <StatusBadge type={item.type} />
                <StatusBadge status={item.status} />
              </span>
            </li>
          ))}
        </ul>
      )}

      {!error && !loading && page < totalPages && (
        <div className="mt-4 flex justify-center">
          <Button variant="secondary" loading={loadingMore} onClick={() => void loadMore()}>Load more</Button>
        </div>
      )}
    </section>
  );
};

export default PlacePanel;
