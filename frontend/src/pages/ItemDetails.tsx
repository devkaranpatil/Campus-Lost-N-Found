import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  claimItemRequest,
  deleteItemRequest,
  getItemRequest,
  markItemReturnedRequest,
  updateItemStatusRequest,
} from '../api/items';
import Button from '../components/common/Button';
import StatusBadge from '../components/items/StatusBadge';
import { useAuth } from '../hooks/useAuth';
import type { Item, ItemStatus } from '../types/item';
import { getErrorMessage } from '../utils/getErrorMessage';
import {
  canManageItem,
  getReporterEmail,
  getReporterName,
} from '../utils/itemOwner';

const formatDate = (value: string) =>
  new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(value));

const ItemDetails = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [item, setItem] = useState<Item | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mutating, setMutating] = useState(false);
  const [claimForm, setClaimForm] = useState({
    studentName: '',
    contactNumber: '',
    rollNumber: '',
    studyYear: '',
  });
  const [returnForm, setReturnForm] = useState({
    name: '',
    email: '',
    studentId: '',
    phone: '',
  });
  const loadedItemId = useRef<string | null>(null);

  useEffect(() => {
    if (!id || loadedItemId.current === id) return;

    loadedItemId.current = id;
    getItemRequest(id)
      .then(setItem)
      .catch((err) => setError(getErrorMessage(err, 'Could not load report')))
      .finally(() => setLoading(false));
  }, [id]);

  const handleDelete = async () => {
    if (!item || !window.confirm('Delete this report?')) return;

    setMutating(true);
    try {
      await deleteItemRequest(item._id);
      navigate('/dashboard');
    } catch (err) {
      setError(getErrorMessage(err, 'Could not delete report'));
    } finally {
      setMutating(false);
    }
  };

  const handleStatusChange = async (status: ItemStatus) => {
    if (!item) return;

    setMutating(true);
    try {
      setItem(await updateItemStatusRequest(item._id, status));
    } catch (err) {
      setError(getErrorMessage(err, 'Could not update status'));
    } finally {
      setMutating(false);
    }
  };

  const handleClaim = async () => {
    if (!item) return;

    if (!user) {
      navigate('/login', { state: { from: { pathname: `/items/${item._id}` } } });
      return;
    }

    setMutating(true);
    setError('');
    try {
      setItem(
        await claimItemRequest(item._id, {
          studentName: claimForm.studentName || user.name,
          contactNumber: claimForm.contactNumber,
          rollNumber: claimForm.rollNumber,
          studyYear: claimForm.studyYear,
        })
      );
    } catch (err) {
      setError(getErrorMessage(err, 'Could not claim item'));
    } finally {
      setMutating(false);
    }
  };

  const handleReturn = async () => {
    if (!item) return;

    setMutating(true);
    setError('');
    try {
      setItem(
        await markItemReturnedRequest(item._id, {
          name: returnForm.name || item.claimedBy?.studentName || '',
          email: returnForm.email || undefined,
          studentId: returnForm.studentId || item.claimedBy?.rollNumber,
          phone: returnForm.phone || item.claimedBy?.contactNumber,
        })
      );
    } catch (err) {
      setError(getErrorMessage(err, 'Could not mark item returned'));
    } finally {
      setMutating(false);
    }
  };

  if (loading) {
    return (
      <main className="min-h-[calc(100vh-73px)] bg-slate-50 px-6 py-10">
        <div className="mx-auto h-96 max-w-4xl animate-pulse rounded-lg bg-white" />
      </main>
    );
  }

  if (!item) {
    return (
      <main className="min-h-[calc(100vh-73px)] bg-slate-50 px-6 py-10">
        <div className="mx-auto max-w-3xl rounded-lg bg-white p-8 text-center">
          <p className="text-sm text-red-600">{error || 'Report not found'}</p>
          <Link to="/browse" className="mt-4 inline-flex text-sm font-semibold">
            Back to browse
          </Link>
        </div>
      </main>
    );
  }

  const canManage = canManageItem(item, user);

  return (
    <main className="min-h-[calc(100vh-73px)] bg-slate-50 px-6 py-10">
      <section className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-[1fr_320px]">
        <article className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          {item.image?.url && (
            <img
              src={item.image.url}
              alt={item.title}
              className="mb-6 max-h-[420px] w-full rounded-lg object-cover"
            />
          )}

          <div className="flex flex-wrap gap-2">
            <StatusBadge type={item.type} />
            <StatusBadge status={item.status} />
          </div>

          <h1 className="mt-4 text-3xl font-semibold text-slate-950">
            {item.title}
          </h1>

          <dl className="mt-6 grid gap-4 border-y border-slate-200 py-5 sm:grid-cols-3">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Category
              </dt>
              <dd className="mt-1 text-sm text-slate-800">{item.category}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Location
              </dt>
              <dd className="mt-1 text-sm text-slate-800">{item.location}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Date
              </dt>
              <dd className="mt-1 text-sm text-slate-800">
                {formatDate(item.itemDate)}
              </dd>
            </div>
          </dl>

          <div className="mt-6">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">
              Description
            </h2>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-slate-700">
              {item.description}
            </p>
          </div>

          {item.claimedBy && (
            <div className="mt-6 rounded-lg bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">
              <h2 className="font-semibold">Claim information</h2>
              <p className="mt-2">
                {item.claimedBy.studentName}
                {item.claimedBy.rollNumber
                  ? ` (${item.claimedBy.rollNumber})`
                  : ''}
              </p>
              <p className="mt-1">{item.claimedBy.contactNumber}</p>
              {item.claimedBy.studyYear && (
                <p className="mt-1">{item.claimedBy.studyYear}</p>
              )}
            </div>
          )}

          {item.returnedTo && (
            <div className="mt-6 rounded-lg bg-emerald-50 p-4 text-sm text-emerald-900 ring-1 ring-emerald-200">
              <h2 className="font-semibold">Returned to</h2>
              <p className="mt-2">{item.returnedTo.name}</p>
              {item.returnedTo.phone && <p className="mt-1">{item.returnedTo.phone}</p>}
            </div>
          )}

          {error && <p className="mt-5 text-sm text-red-600">{error}</p>}
        </article>

        <aside className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-semibold text-slate-950">
              Contact reporter
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              Shared by {getReporterName(item)}
            </p>
            {getReporterEmail(item) && (
              <p className="mt-1 text-sm text-slate-600">
                {getReporterEmail(item)}
              </p>
            )}
            <div className="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
              {item.contactInfo}
            </div>
          </div>

          {item.status === 'OPEN' && (
            <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-semibold text-slate-950">
                Claim item
              </h2>
              <div className="mt-4 space-y-3">
                <input
                  value={claimForm.studentName}
                  onChange={(event) =>
                    setClaimForm((current) => ({
                      ...current,
                      studentName: event.target.value,
                    }))
                  }
                  placeholder={user?.name || 'Student name'}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  value={claimForm.contactNumber}
                  onChange={(event) =>
                    setClaimForm((current) => ({
                      ...current,
                      contactNumber: event.target.value,
                    }))
                  }
                  placeholder="Contact number"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  value={claimForm.rollNumber}
                  onChange={(event) =>
                    setClaimForm((current) => ({
                      ...current,
                      rollNumber: event.target.value,
                    }))
                  }
                  placeholder="Roll number"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  value={claimForm.studyYear}
                  onChange={(event) =>
                    setClaimForm((current) => ({
                      ...current,
                      studyYear: event.target.value,
                    }))
                  }
                  placeholder="Study year"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <Button
                  type="button"
                  loading={mutating}
                  onClick={() => void handleClaim()}
                  className="w-full"
                >
                  Submit claim
                </Button>
              </div>
            </div>
          )}

          {canManage && (
            <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-semibold text-slate-950">
                Manage report
              </h2>
              <div className="mt-4 grid grid-cols-3 gap-2">
                {(['OPEN', 'CLAIMED', 'RETURNED'] as ItemStatus[]).map(
                  (status) => (
                    <button
                      key={status}
                      type="button"
                      disabled={mutating || item.status === status}
                      onClick={() => void handleStatusChange(status)}
                      className="rounded-lg border border-slate-300 px-2 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:bg-slate-100 disabled:text-slate-400"
                    >
                      {status}
                    </button>
                  )
                )}
              </div>
              {item.status === 'CLAIMED' && (
                <div className="mt-5 space-y-3 border-t border-slate-200 pt-4">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Mark returned
                  </h3>
                  <input
                    value={returnForm.name}
                    onChange={(event) =>
                      setReturnForm((current) => ({
                        ...current,
                        name: event.target.value,
                      }))
                    }
                    placeholder={item.claimedBy?.studentName || 'Recipient name'}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    value={returnForm.phone}
                    onChange={(event) =>
                      setReturnForm((current) => ({
                        ...current,
                        phone: event.target.value,
                      }))
                    }
                    placeholder={item.claimedBy?.contactNumber || 'Phone'}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <Button
                    type="button"
                    loading={mutating}
                    onClick={() => void handleReturn()}
                    className="w-full"
                  >
                    Mark returned
                  </Button>
                </div>
              )}
              <div className="mt-4 flex gap-3">
                <Link to={`/items/${item._id}/edit`} className="flex-1">
                  <Button variant="secondary" className="w-full">
                    Edit
                  </Button>
                </Link>
                <Button
                  type="button"
                  variant="secondary"
                  loading={mutating}
                  onClick={handleDelete}
                  className="flex-1 border-red-200 text-red-700 hover:bg-red-50"
                >
                  Delete
                </Button>
              </div>
            </div>
          )}
        </aside>
      </section>
    </main>
  );
};

export default ItemDetails;
