import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { getItemsPageRequest, getMapSummaryRequest } from '../api/items';
import CampusHeatMap from '../components/map/CampusHeatMap';
import type { LocationCount } from '../types/map';
import Button from '../components/common/Button';
import EmptyState from '../components/common/EmptyState';
import Icon from '../components/common/Icon';
import ItemCard from '../components/items/ItemCard';
import {
  CAMPUS_LOCATIONS,
  ITEM_CATEGORIES,
  ITEM_STATUSES,
  ITEM_TYPES,
  type CampusLocation,
  type Item,
  type ItemFilters,
} from '../types/item';
import { getErrorMessage } from '../utils/getErrorMessage';

const Browse = () => {
  const [items, setItems] = useState<Item[]>([]);
  const [filters, setFilters] = useState<ItemFilters>({});
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  // Filters the visible results were loaded with, so "Load more" stays consistent
  // even if the form was edited but not yet submitted.
  const [appliedFilters, setAppliedFilters] = useState<ItemFilters>({});
  const loadedInitialItems = useRef(false);
  const [view, setView] = useState<'list' | 'map'>('list');
  const [mapRows, setMapRows] = useState<LocationCount[]>([]);

  const loadItems = async (nextFilters = filters) => {
    setError('');
    setLoading(true);
    try {
      const result = await getItemsPageRequest(nextFilters, 1);
      setItems(result.items);
      setPage(result.page);
      setTotalPages(result.totalPages);
      setTotal(result.total);
      setAppliedFilters(nextFilters);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load item reports'));
    } finally {
      setLoading(false);
    }
  };

  const loadMore = async () => {
    setError('');
    setLoadingMore(true);
    try {
      const result = await getItemsPageRequest(appliedFilters, page + 1);
      setItems((current) => [...current, ...result.items]);
      setPage(result.page);
      setTotalPages(result.totalPages);
      setTotal(result.total);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load more reports'));
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    if (loadedInitialItems.current) return;
    loadedInitialItems.current = true;
    void loadItems({});
  }, []);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void loadItems(filters);
  };

  // The map shows where open reports cluster, following the type filter.
  useEffect(() => {
    if (view !== 'map') return;
    getMapSummaryRequest({ type: appliedFilters.type || '', status: 'OPEN' })
      .then(setMapRows)
      .catch(() => setMapRows([]));
  }, [view, appliedFilters.type]);

  const showLocation = (location: CampusLocation) => {
    const next = { ...filters, location };
    setFilters(next);
    setView('list');
    void loadItems(next);
  };

  const updateFilter = (key: keyof ItemFilters, value: string) => {
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const clearFilters = () => {
    setFilters({});
    void loadItems({});
  };

  const hasFilters = Object.values(filters).some(Boolean);

  return (
    <main className="app-page browse-page">
      <section className="page-frame">
        <header className="page-hero">
          <div>
            <p className="page-kicker">Community bulletin</p>
            <h1 className="page-title">Explore the lost &amp; found.</h1>
            <p className="page-subtitle">Search what has been reported around campus, narrow the details, and open a report when you spot a possible match.</p>
          </div>
          <div className="page-actions">
            <Link to="/report/lost"><Button variant="secondary" icon={<Icon name="plus" size={16} />}>Report lost</Button></Link>
            <Link to="/report/found"><Button icon={<Icon name="sparkle" size={16} />}>Report found</Button></Link>
          </div>
        </header>

        <form onSubmit={handleSubmit} className="browse-filter-panel">
          <div className="filter-search">
            <Icon name="search" size={17} />
            <input
              value={filters.search || ''}
              onChange={(event) => updateFilter('search', event.target.value)}
              placeholder="Search an item, brand, color, or detail"
              aria-label="Search reports"
            />
          </div>
          <select value={filters.type || ''} onChange={(event) => updateFilter('type', event.target.value)} aria-label="Filter by report type">
            <option value="">All reports</option>
            {ITEM_TYPES.map((type) => <option key={type} value={type}>{type === 'LOST' ? 'Lost items' : 'Found items'}</option>)}
          </select>
          <select value={filters.category || ''} onChange={(event) => updateFilter('category', event.target.value)} aria-label="Filter by category">
            <option value="">Any category</option>
            {ITEM_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
          </select>
          <select value={filters.location || ''} onChange={(event) => updateFilter('location', event.target.value)} aria-label="Filter by location">
            <option value="">Everywhere</option>
            {CAMPUS_LOCATIONS.map((location) => <option key={location} value={location}>{location}</option>)}
          </select>
          <select value={filters.status || ''} onChange={(event) => updateFilter('status', event.target.value)} aria-label="Filter by status">
            <option value="">Any status</option>
            {ITEM_STATUSES.map((status) => <option key={status} value={status}>{status[0]}{status.slice(1).toLowerCase()}</option>)}
          </select>
          <Button type="submit" loading={loading} icon={<Icon name="filter" size={16} />}>Filter</Button>
        </form>

        <div className="browse-results-bar">
          <p>{loading ? 'Finding reports around campus…' : <><strong>{total}</strong> {total === 1 ? 'report' : 'reports'} on the desk</>}</p>
          {hasFilters ? <button className="filter-reset" type="button" onClick={clearFilters}>Clear filters <Icon name="close" size={13} /></button> : <span>Updated as reports come in</span>}
        </div>

        <div className="mb-4 flex gap-2" role="tablist" aria-label="View">
          {(['list', 'map'] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="tab"
              aria-selected={view === option}
              onClick={() => setView(option)}
              className={`rounded-full px-4 py-1.5 text-sm font-medium ring-1 ring-inset transition ${view === option ? 'bg-slate-900 text-white ring-slate-900' : 'bg-white text-slate-600 ring-slate-300 hover:bg-slate-50'}`}
            >
              {option === 'list' ? 'List' : 'Campus map'}
            </button>
          ))}
        </div>

        {error && <p className="app-error" role="alert">{error}</p>}

        {view === 'map' ? (
          <CampusHeatMap
            rows={mapRows}
            selected={filters.location || undefined}
            onSelect={showLocation}
            caption={`Where open ${appliedFilters.type === 'LOST' ? 'lost' : appliedFilters.type === 'FOUND' ? 'found' : ''} reports are on campus.`.replace('  ', ' ')}
          />
        ) : (
        <div>
          {loading ? (
            <div className="load-grid" aria-label="Loading reports">
              {Array.from({ length: 6 }).map((_, index) => <div key={index} className="load-card" />)}
            </div>
          ) : items.length > 0 ? (
            <>
              <div className="item-grid">
                {items.map((item) => <ItemCard key={item._id} item={item} />)}
              </div>
              {page < totalPages && (
                <div className="mt-8 flex justify-center">
                  <Button variant="secondary" loading={loadingMore} onClick={() => void loadMore()}>
                    Load more ({total - items.length} left)
                  </Button>
                </div>
              )}
            </>
          ) : (
            <EmptyState
              title="Nothing matches that search"
              message="Try a broader detail, clear a filter, or put a new report on the desk."
              action={<Link to="/report/found"><Button icon={<Icon name="plus" size={16} />}>Create a report</Button></Link>}
            />
          )}
        </div>
        )}
      </section>
    </main>
  );
};

export default Browse;
