import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  createClaimRequest,
  getMyClaimsRequest,
  withdrawClaimRequest,
} from '../api/claims';
import {
  getItemRequest,
} from '../api/items';
import { createReportRequest } from '../api/moderation';
import Button from '../components/common/Button';
import StatusBadge from '../components/items/StatusBadge';
import { useAuth } from '../hooks/useAuth';
import type { Claim } from '../types/claim';
import type { Item } from '../types/item';
import { REPORT_REASONS, REPORT_REASON_LABELS, type ReportReason } from '../types/moderation';
import { getErrorMessage } from '../utils/getErrorMessage';
import {
  canManageItem,
  getReporterEmail,
  getReporterId,
  getReporterName,
} from '../utils/itemOwner';

const formatDate = (value: string) =>
  new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(value));

const emptyClaimForm = {
  studentName: '',
  contactNumber: '',
  rollNumber: '',
  studyYear: '',
  message: '',
};

const ItemDetails = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [item, setItem] = useState<Item | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // The current user's own claims on this item (usually 0 or 1 relevant one).
  const [myClaims, setMyClaims] = useState<Claim[]>([]);
  const [claimForm, setClaimForm] = useState(emptyClaimForm);
  const [claimSubmitting, setClaimSubmitting] = useState(false);
  const [claimError, setClaimError] = useState('');

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<ReportReason>('SPAM');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportSubmitted, setReportSubmitted] = useState(false);
  const [reportError, setReportError] = useState('');

  const loadedItemId = useRef<string | null>(null);

  useEffect(() => {
    if (!id || loadedItemId.current === id) return;

    loadedItemId.current = id;
    getItemRequest(id)
      .then(setItem)
      .catch((err) => setError(getErrorMessage(err, 'Could not load report')))
      .finally(() => setLoading(false));
  }, [id]);

  const canManage = item ? canManageItem(item, user) : false;

  // Load the current user's claims for this item (to know if they already
  // have one pending/rejected) - only relevant when they might claim it.
  useEffect(() => {
    if (!item || !user || canManage) return;

    getMyClaimsRequest()
      .then((claims) =>
        setMyClaims(
          claims.filter((claim) => {
            const claimItemId =
              typeof claim.item === 'string' ? claim.item : claim.item._id;
            return claimItemId === item._id;
          })
        )
      )
      .catch(() => {
        // Non-critical - the claim form will just show without prior context.
      });
  }, [item, user, canManage]);

  const handleClaimSubmit = async () => {
    if (!item) return;

    if (!user) {
      navigate('/login', { state: { from: { pathname: `/items/${item._id}` } } });
      return;
    }

    setClaimSubmitting(true);
    setClaimError('');
    try {
      const claim = await createClaimRequest({
        itemId: item._id,
        studentName: claimForm.studentName || user.name,
        contactNumber: claimForm.contactNumber,
        rollNumber: claimForm.rollNumber || undefined,
        studyYear: claimForm.studyYear || undefined,
        message: claimForm.message || undefined,
      });
      setMyClaims((current) => [claim, ...current]);
      setClaimForm(emptyClaimForm);
    } catch (err) {
      setClaimError(getErrorMessage(err, 'Could not submit claim'));
    } finally {
      setClaimSubmitting(false);
    }
  };

  const handleWithdraw = async (claim: Claim) => {
    if (!window.confirm('Withdraw your claim?')) return;

    setClaimSubmitting(true);
    setClaimError('');
    try {
      await withdrawClaimRequest(claim._id);
      setMyClaims((current) =>
        current.map((c) =>
          c._id === claim._id ? { ...c, status: 'WITHDRAWN' } : c
        )
      );
    } catch (err) {
      setClaimError(getErrorMessage(err, 'Could not withdraw claim'));
    } finally {
      setClaimSubmitting(false);
    }
  };

  const handleReportSubmit = async () => {
    if (!item) return;

    setReportSubmitting(true);
    setReportError('');
    try {
      await createReportRequest(item._id, {
        reason: reportReason,
        details: reportDetails || undefined,
      });
      setReportSubmitted(true);
      setReportOpen(false);
    } catch (err) {
      setReportError(getErrorMessage(err, 'Could not submit report'));
    } finally {
      setReportSubmitting(false);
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

  const isReporter = user ? getReporterId(item) === user.id : false;
  const myActiveClaim = myClaims.find((claim) => claim.status === 'PENDING');
  const myLatestClaim = myClaims[0];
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

          {/* Report inappropriate/fake post - any signed-in non-owner viewer */}
          {user && !isReporter && (
            <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
              {reportSubmitted ? (
                <p className="text-sm text-emerald-700">
                  Thanks - this post has been reported and our moderators will
                  take a look.
                </p>
              ) : reportOpen ? (
                <div className="space-y-3">
                  <h2 className="text-base font-semibold text-slate-950">
                    Report this post
                  </h2>
                  <select
                    value={reportReason}
                    onChange={(event) =>
                      setReportReason(event.target.value as ReportReason)
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {REPORT_REASONS.map((reason) => (
                      <option key={reason} value={reason}>
                        {REPORT_REASON_LABELS[reason]}
                      </option>
                    ))}
                  </select>
                  <textarea
                    value={reportDetails}
                    onChange={(event) => setReportDetails(event.target.value)}
                    placeholder="Anything else moderators should know? (optional)"
                    rows={3}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  {reportError && (
                    <p className="text-sm text-red-600">{reportError}</p>
                  )}
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setReportOpen(false)}
                      className="flex-1"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      loading={reportSubmitting}
                      onClick={() => void handleReportSubmit()}
                      className="flex-1 border-red-200 text-red-700 hover:bg-red-50"
                    >
                      Submit report
                    </Button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setReportOpen(true)}
                  className="text-sm font-medium text-slate-500 hover:text-red-600"
                >
                  Report inappropriate or fake post
                </button>
              )}
            </div>
          )}

          {/* Claim this item - visible to non-owners while the report is open */}
          {item.status === 'OPEN' && !canManage && !isReporter && (
            <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-semibold text-slate-950">
                Claim item
              </h2>

              {myActiveClaim ? (
                <div className="mt-4 space-y-3">
                  <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
                    Your claim is pending review by the reporter.
                  </p>
                  <Button
                    type="button"
                    variant="secondary"
                    loading={claimSubmitting}
                    onClick={() => void handleWithdraw(myActiveClaim)}
                    className="w-full"
                  >
                    Withdraw claim
                  </Button>
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  {myLatestClaim?.status === 'REJECTED' && (
                    <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-900 ring-1 ring-rose-200">
                      Your previous claim wasn't accepted
                      {myLatestClaim.decisionNote
                        ? `: ${myLatestClaim.decisionNote}`
                        : '.'}{' '}
                      You can submit a new one below.
                    </p>
                  )}
                  <input
                    value={claimForm.studentName}
                    onChange={(event) =>
                      setClaimForm((current) => ({
                        ...current,
                        studentName: event.target.value,
                      }))
                    }
                    placeholder={user?.name || 'Your name'}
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
                  <textarea
                    value={claimForm.message}
                    onChange={(event) =>
                      setClaimForm((current) => ({
                        ...current,
                        message: event.target.value,
                      }))
                    }
                    placeholder="How can you describe/identify this item? (optional but helps the reporter verify you)"
                    rows={3}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  {claimError && (
                    <p className="text-sm text-red-600">{claimError}</p>
                  )}
                  <Button
                    type="button"
                    loading={claimSubmitting}
                    onClick={() => void handleClaimSubmit()}
                    className="w-full"
                  >
                    Submit claim
                  </Button>
                </div>
              )}
            </div>
          )}

          {canManage && (
            <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-semibold text-slate-950">
                Manage report
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Review all claims, contact claimants, and update this report from one page.
              </p>
              <Link to={`/items/${item._id}/manage`} className="mt-4 block">
                <Button className="w-full">Manage claims & report</Button>
              </Link>
            </div>
          )}
        </aside>
      </section>
    </main>
  );
};

export default ItemDetails;
