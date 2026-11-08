import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { disposeItemRequest } from '../../api/admin';
import { getItemsPageRequest, updateItemStatusRequest } from '../../api/items';
import type { DisposalOutcome, Item } from '../../types/item';
import { getErrorMessage } from '../../utils/getErrorMessage';
import Button from '../common/Button';

const formatDate = (value?: string) =>
  value ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value)) : '—';

/** Found items nobody claimed before they were archived: donate, dispose, or reopen. */
const UnclaimedItems = () => {
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setItems((await getItemsPageRequest({ status: 'ARCHIVED', type: 'FOUND' }, 1, 100)).items);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load unclaimed items'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const dispose = async (item: Item, outcome: DisposalOutcome) => {
    const note = window.prompt(outcome === 'DONATED' ? 'Donated to (optional):' : 'How was it disposed of? (optional)', '');
    if (note === null) return;
    setBusyId(item._id);
    try {
      const updated = await disposeItemRequest(item._id, { outcome, note: note || undefined });
      setItems((current) => current.map((entry) => (entry._id === updated._id ? { ...entry, disposal: updated.disposal } : entry)));
    } catch (err) {
      setError(getErrorMessage(err, 'Could not update item'));
    } finally {
      setBusyId('');
    }
  };

  const reopen = async (item: Item) => {
    setBusyId(item._id);
    try {
      await updateItemStatusRequest(item._id, 'OPEN');
      setItems((current) => current.filter((entry) => entry._id !== item._id));
    } catch (err) {
      setError(getErrorMessage(err, 'Could not reopen report'));
    } finally {
      setBusyId('');
    }
  };

  const pending = items.filter((item) => !item.disposal);
  const closed = items.filter((item) => item.disposal);

  return (
    <div className="mt-6 space-y-4">
      <p className="text-sm text-slate-600">Found reports are archived automatically after a long stretch without activity. Decide what happens to the physical item here.</p>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {loading ? (
        <div className="h-40 animate-pulse rounded-lg border border-slate-200 bg-white" />
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white px-6 py-12 text-center text-sm text-slate-500">No archived found items right now.</div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr><th className="px-4 py-3">Item</th><th className="px-4 py-3">Archived</th><th className="px-4 py-3">Outcome</th><th className="px-4 py-3">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {[...pending, ...closed].map((item) => (
                <tr key={item._id}>
                  <td className="px-4 py-3"><Link to={`/items/${item._id}`} className="font-semibold text-slate-950 hover:underline">{item.title}</Link><p className="text-slate-500">{item.category} · {item.location}</p></td>
                  <td className="px-4 py-3 text-slate-700">{formatDate(item.archivedAt)}</td>
                  <td className="px-4 py-3 text-slate-700">
                    {item.disposal ? `${item.disposal.outcome === 'DONATED' ? 'Donated' : 'Disposed'} ${formatDate(item.disposal.at)}${item.disposal.note ? ` · ${item.disposal.note}` : ''}` : <span className="text-amber-700">Awaiting decision</span>}
                  </td>
                  <td className="px-4 py-3">
                    {!item.disposal && (
                      <div className="flex flex-wrap gap-2">
                        <Button variant="secondary" loading={busyId === item._id} onClick={() => void dispose(item, 'DONATED')}>Donate</Button>
                        <Button variant="secondary" loading={busyId === item._id} onClick={() => void dispose(item, 'DISPOSED')}>Dispose</Button>
                        <Button variant="quiet" loading={busyId === item._id} onClick={() => void reopen(item)}>Reopen</Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default UnclaimedItems;
