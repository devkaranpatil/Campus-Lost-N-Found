import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { getItemRequest, updateItemRequest } from '../api/items';
import Button from '../components/common/Button';
import ItemForm from '../components/items/ItemForm';
import { useAuth } from '../hooks/useAuth';
import type { Item, ItemPayload } from '../types/item';
import { getErrorMessage } from '../utils/getErrorMessage';
import { canManageItem } from '../utils/itemOwner';

const EditItem = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [item, setItem] = useState<Item | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const loadedItemId = useRef<string | null>(null);
  const submitLocked = useRef(false);

  useEffect(() => {
    if (!id || loadedItemId.current === id) return;

    loadedItemId.current = id;
    getItemRequest(id)
      .then(setItem)
      .catch((err) => setError(getErrorMessage(err, 'Could not load report')))
      .finally(() => setLoading(false));
  }, [id]);

  const handleSubmit = async (payload: ItemPayload) => {
    if (!item || submitting || submitLocked.current) return;

    submitLocked.current = true;
    setError('');
    setSubmitting(true);
    try {
      const updated = await updateItemRequest(item._id, payload);
      navigate(`/items/${updated._id}`);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not update report'));
    } finally {
      setSubmitting(false);
      submitLocked.current = false;
    }
  };

  if (loading) {
    return (
      <main className="min-h-[calc(100vh-73px)] bg-slate-50 px-6 py-10">
        <div className="mx-auto h-96 max-w-3xl animate-pulse rounded-lg bg-white" />
      </main>
    );
  }

  if (!item || !canManageItem(item, user)) {
    return (
      <main className="min-h-[calc(100vh-73px)] bg-slate-50 px-6 py-10">
        <div className="mx-auto max-w-3xl rounded-lg bg-white p-8 text-center">
          <p className="text-sm text-slate-600">
            {error || 'You do not have permission to edit this report.'}
          </p>
          <Link to="/browse" className="mt-4 inline-flex">
            <Button variant="secondary">Back to browse</Button>
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-[calc(100vh-73px)] bg-slate-50 px-6 py-10">
      <section className="mx-auto max-w-3xl rounded-lg border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        {error && (
          <div className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}
        <ItemForm
          type={item.type}
          initialItem={item}
          submitting={submitting}
          onSubmit={handleSubmit}
        />
      </section>
    </main>
  );
};

export default EditItem;
