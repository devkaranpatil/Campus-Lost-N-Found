import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { deleteItemRequest, getMyItemsRequest } from '../api/items';
import Button from '../components/common/Button';
import EmptyState from '../components/common/EmptyState';
import ItemCard from '../components/items/ItemCard';
import { useAuth } from '../hooks/useAuth';
import type { Item } from '../types/item';
import { getErrorMessage } from '../utils/getErrorMessage';

const Dashboard = () => {
  const { user } = useAuth();
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const loadedInitialItems = useRef(false);

  const loadItems = async () => {
    setError('');
    setLoading(true);
    try {
      setItems(await getMyItemsRequest());
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load your reports'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (loadedInitialItems.current) return;

    loadedInitialItems.current = true;
    void loadItems();
  }, []);

  const handleDelete = async (item: Item) => {
    if (!window.confirm(`Delete "${item.title}"?`)) return;

    try {
      await deleteItemRequest(item._id);
      setItems((current) => current.filter((currentItem) => currentItem._id !== item._id));
    } catch (err) {
      setError(getErrorMessage(err, 'Could not delete report'));
    }
  };

  return (
    <main className="min-h-[calc(100vh-73px)] bg-slate-50">
      <section className="mx-auto max-w-6xl px-6 py-10">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              Dashboard
            </p>
            <h1 className="mt-2 text-3xl font-semibold text-slate-950">
              Your reports
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Signed in as {user?.name} ({user?.role})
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

        {error && <p className="mt-6 text-sm text-red-600">{error}</p>}

        <div className="mt-8">
          {loading ? (
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 3 }).map((_, index) => (
                <div
                  key={index}
                  className="h-72 animate-pulse rounded-lg border border-slate-200 bg-white"
                />
              ))}
            </div>
          ) : items.length > 0 ? (
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {items.map((item) => (
                <div key={item._id} className="space-y-3">
                  <ItemCard item={item} />
                  <div className="flex gap-3">
                    <Link to={`/items/${item._id}/edit`} className="flex-1">
                      <Button variant="secondary" className="w-full">
                        Edit
                      </Button>
                    </Link>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => void handleDelete(item)}
                      className="flex-1 border-red-200 text-red-700 hover:bg-red-50"
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No reports yet"
              message="Create your first lost or found report so classmates can help recover the item."
              action={
                <Link to="/report/lost">
                  <Button>Create lost report</Button>
                </Link>
              }
            />
          )}
        </div>
      </section>
    </main>
  );
};

export default Dashboard;
