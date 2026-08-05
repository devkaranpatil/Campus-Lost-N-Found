import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { getItemsRequest } from '../api/items';
import Button from '../components/common/Button';
import EmptyState from '../components/common/EmptyState';
import ItemCard from '../components/items/ItemCard';
import {
  CAMPUS_LOCATIONS,
  ITEM_CATEGORIES,
  ITEM_STATUSES,
  ITEM_TYPES,
  type Item,
  type ItemFilters,
} from '../types/item';
import { getErrorMessage } from '../utils/getErrorMessage';

const Browse = () => {
  const [items, setItems] = useState<Item[]>([]);
  const [filters, setFilters] = useState<ItemFilters>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const loadedInitialItems = useRef(false);

  const loadItems = async (nextFilters = filters) => {
    setError('');
    setLoading(true);
    try {
      setItems(await getItemsRequest(nextFilters));
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load item reports'));
    } finally {
      setLoading(false);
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

  const updateFilter = (key: keyof ItemFilters, value: string) => {
    setFilters((current) => ({ ...current, [key]: value }));
  };

  return (
    <main className="min-h-[calc(100vh-73px)] bg-slate-50">
      <section className="mx-auto max-w-6xl px-6 py-10">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              Campus reports
            </p>
            <h1 className="mt-2 text-3xl font-semibold text-slate-950">
              Browse lost and found items
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
              Search reports, narrow by category or campus location, and open a
              report to contact the student who posted it.
            </p>
          </div>

          <div className="flex gap-3">
            <Link to="/report/lost">
              <Button variant="secondary">Report Lost</Button>
            </Link>
            <Link to="/report/found">
              <Button>Report Found</Button>
            </Link>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="mt-8 grid gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-6"
        >
          <input
            value={filters.search || ''}
            onChange={(event) => updateFilter('search', event.target.value)}
            placeholder="Search title or description"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900 md:col-span-2"
          />

          <select
            value={filters.type || ''}
            onChange={(event) => updateFilter('type', event.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">All types</option>
            {ITEM_TYPES.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>

          <select
            value={filters.category || ''}
            onChange={(event) => updateFilter('category', event.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">All categories</option>
            {ITEM_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>

          <select
            value={filters.location || ''}
            onChange={(event) => updateFilter('location', event.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">All locations</option>
            {CAMPUS_LOCATIONS.map((location) => (
              <option key={location} value={location}>
                {location}
              </option>
            ))}
          </select>

          <select
            value={filters.status || ''}
            onChange={(event) => updateFilter('status', event.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">All statuses</option>
            {ITEM_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>

          <Button type="submit" loading={loading} className="md:col-start-6">
            Search
          </Button>
        </form>

        {error && <p className="mt-6 text-sm text-red-600">{error}</p>}

        <div className="mt-8">
          {loading ? (
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, index) => (
                <div
                  key={index}
                  className="h-72 animate-pulse rounded-lg border border-slate-200 bg-white"
                />
              ))}
            </div>
          ) : items.length > 0 ? (
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {items.map((item) => (
                <ItemCard key={item._id} item={item} />
              ))}
            </div>
          ) : (
            <EmptyState
              title="No reports found"
              message="Try clearing a filter or create the first report for this item."
              action={
                <Link to="/report/found">
                  <Button>Create a report</Button>
                </Link>
              }
            />
          )}
        </div>
      </section>
    </main>
  );
};

export default Browse;
