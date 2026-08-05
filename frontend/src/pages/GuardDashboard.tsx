import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  deleteItemRequest,
  getItemsRequest,
  markItemReturnedRequest,
} from '../api/items';
import Button from '../components/common/Button';
import StatusBadge from '../components/items/StatusBadge';
import { useAuth } from '../hooks/useAuth';
import type { Item, ItemStatus } from '../types/item';
import { getErrorMessage } from '../utils/getErrorMessage';

type GuardTab = 'ALL' | 'OPEN' | 'CLAIMED' | 'RETURNED';

const tabs: GuardTab[] = ['ALL', 'OPEN', 'CLAIMED', 'RETURNED'];

const formatDate = (value?: string) => {
  if (!value) return 'Not recorded';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value));
};

const statusForFilter = (tab: GuardTab): ItemStatus | '' =>
  tab === 'ALL' ? '' : tab;

const GuardDashboard = () => {
  const { user, loading: authLoading } = useAuth();
  const [items, setItems] = useState<Item[]>([]);
  const [activeTab, setActiveTab] = useState<GuardTab>('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mutatingId, setMutatingId] = useState('');
  const loadedInitialItems = useRef(false);

  const loadItems = async () => {
    setError('');
    setLoading(true);
    try {
      setItems(await getItemsRequest());
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load guard dashboard'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (loadedInitialItems.current) return;

    loadedInitialItems.current = true;
    void loadItems();
  }, []);

  const filteredItems = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    const status = statusForFilter(activeTab);

    return items.filter((item) => {
      const matchesStatus = !status || item.status === status;
      const matchesSearch =
        !normalizedSearch ||
        [item.title, item.description, item.category, item.location]
          .join(' ')
          .toLowerCase()
          .includes(normalizedSearch);

      return matchesStatus && matchesSearch;
    });
  }, [activeTab, items, search]);

  const countFor = (tab: GuardTab) => {
    const status = statusForFilter(tab);
    return status ? items.filter((item) => item.status === status).length : items.length;
  };

  const handleDelete = async (item: Item) => {
    if (!window.confirm(`Delete "${item.title}"?`)) return;

    setMutatingId(item._id);
    setError('');
    try {
      await deleteItemRequest(item._id);
      setItems((current) =>
        current.filter((currentItem) => currentItem._id !== item._id)
      );
    } catch (err) {
      setError(getErrorMessage(err, 'Could not delete item'));
    } finally {
      setMutatingId('');
    }
  };

  const handleReturned = async (item: Item) => {
    setMutatingId(item._id);
    setError('');
    try {
      const updatedItem = await markItemReturnedRequest(item._id, {
        name: item.claimedBy?.studentName || 'Returned student',
        studentId: item.claimedBy?.rollNumber,
        phone: item.claimedBy?.contactNumber,
      });
      setItems((current) =>
        current.map((currentItem) =>
          currentItem._id === updatedItem._id ? updatedItem : currentItem
        )
      );
    } catch (err) {
      setError(getErrorMessage(err, 'Could not mark item returned'));
    } finally {
      setMutatingId('');
    }
  };

  if (authLoading) {
    return (
      <main className="min-h-[calc(100vh-73px)] bg-slate-50 px-6 py-10">
        <div className="mx-auto h-96 max-w-6xl animate-pulse rounded-lg bg-white" />
      </main>
    );
  }

  if (user?.role !== 'ADMIN') {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <main className="min-h-[calc(100vh-73px)] bg-slate-50">
      <section className="mx-auto max-w-6xl px-6 py-10">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              Guard desk
            </p>
            <h1 className="mt-2 text-3xl font-semibold text-slate-950">
              Item operations
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Review campus reports, handle claimed items, and close returned cases.
            </p>
          </div>

          <Link to="/report/found">
            <Button>Add found item</Button>
          </Link>
        </div>

        <div className="mt-8 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {tabs.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={`rounded-lg px-4 py-2 text-sm font-semibold ring-1 transition ${
                    activeTab === tab
                      ? 'bg-slate-900 text-white ring-slate-900'
                      : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {tab} ({countFor(tab)})
                </button>
              ))}
            </div>

            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search item, category, location"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900 lg:max-w-sm"
            />
          </div>
        </div>

        {error && <p className="mt-6 text-sm text-red-600">{error}</p>}

        <div className="mt-6 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          {loading ? (
            <div className="h-72 animate-pulse bg-white" />
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Item</th>
                    <th className="px-4 py-3">Location</th>
                    <th className="px-4 py-3">Claim</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredItems.map((item) => (
                    <tr key={item._id} className="align-top">
                      <td className="px-4 py-4">
                        <div className="flex gap-3">
                          {item.image?.url ? (
                            <img
                              src={item.image.url}
                              alt={item.title}
                              className="h-16 w-16 rounded-lg object-cover"
                              loading="lazy"
                            />
                          ) : (
                            <div className="h-16 w-16 rounded-lg bg-slate-100" />
                          )}
                          <div>
                            <Link
                              to={`/items/${item._id}`}
                              className="font-semibold text-slate-950 hover:underline"
                            >
                              {item.title}
                            </Link>
                            <p className="mt-1 text-slate-500">{item.category}</p>
                            <p className="mt-1 text-xs text-slate-400">
                              {formatDate(item.itemDate)}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4 text-slate-700">{item.location}</td>
                      <td className="px-4 py-4 text-slate-700">
                        {item.claimedBy ? (
                          <>
                            <p className="font-medium">{item.claimedBy.studentName}</p>
                            <p className="text-slate-500">
                              {item.claimedBy.rollNumber || 'No roll number'}
                            </p>
                            <p className="text-slate-500">
                              {formatDate(item.claimedBy.claimedDate)}
                            </p>
                          </>
                        ) : (
                          <span className="text-slate-400">No claim</span>
                        )}
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex flex-wrap gap-2">
                          <StatusBadge type={item.type} />
                          <StatusBadge status={item.status} />
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex flex-wrap gap-2">
                          <Link to={`/items/${item._id}/edit`}>
                            <Button variant="secondary">Edit</Button>
                          </Link>
                          {item.status === 'CLAIMED' && (
                            <Button
                              type="button"
                              loading={mutatingId === item._id}
                              onClick={() => void handleReturned(item)}
                            >
                              Returned
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="secondary"
                            loading={mutatingId === item._id}
                            onClick={() => void handleDelete(item)}
                            className="border-red-200 text-red-700 hover:bg-red-50"
                          >
                            Delete
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}

                  {filteredItems.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-12 text-center text-slate-500">
                        No items match this view.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </main>
  );
};

export default GuardDashboard;
