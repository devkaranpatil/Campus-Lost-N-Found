import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getMyClaimsRequest, withdrawClaimRequest } from '../api/claims';
import Button from '../components/common/Button';
import EmptyState from '../components/common/EmptyState';
import StatusBadge from '../components/items/StatusBadge';
import ClaimThread from '../components/claims/ClaimThread';
import PickupCode from '../components/claims/PickupCode';
import { useAuth } from '../hooks/useAuth';
import type { Claim, ClaimStatus } from '../types/claim';
import type { ItemStatus, ItemType } from '../types/item';
import { getErrorMessage } from '../utils/getErrorMessage';

type ClaimFilter = 'ALL' | ItemType;

const claimBadgeStatus = (status: ClaimStatus): ItemStatus =>
  status === 'PENDING' ? 'OPEN' : status === 'ACCEPTED' ? 'CLAIMED' : 'RETURNED';

const formatDate = (value: string) =>
  new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value));

const MyClaims = () => {
  const { user } = useAuth();
  const [claims, setClaims] = useState<Claim[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<ClaimFilter>('ALL');
  const [withdrawingId, setWithdrawingId] = useState('');

  useEffect(() => {
    const loadClaims = async () => {
      setError('');
      setLoading(true);
      try {
        setClaims(await getMyClaimsRequest());
      } catch (err) {
        setError(getErrorMessage(err, 'Could not load your claims'));
      } finally {
        setLoading(false);
      }
    };

    void loadClaims();
  }, []);

  const handleWithdraw = async (claim: Claim) => {
    if (!window.confirm('Withdraw this claim?')) return;

    setWithdrawingId(claim._id);
    try {
      await withdrawClaimRequest(claim._id);
      setClaims((current) =>
        current.map((entry) =>
          entry._id === claim._id ? { ...entry, status: 'WITHDRAWN' } : entry
        )
      );
    } catch (err) {
      setError(getErrorMessage(err, 'Could not withdraw claim'));
    } finally {
      setWithdrawingId('');
    }
  };

  const visibleClaims = claims.filter((claim) => {
    if (filter === 'ALL') return true;
    return typeof claim.item === 'object' && claim.item !== null && claim.item.type === filter;
  });

  return (
    <main className="min-h-[calc(100vh-73px)] bg-slate-50">
      <section className="mx-auto max-w-4xl px-6 py-10">
        <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">My claims</p>
        <h1 className="mt-2 text-3xl font-semibold text-slate-950">Claim details</h1>
        <p className="mt-2 text-sm text-slate-600">
          Review every claim you submitted for lost and found reports.
        </p>

        <div className="mt-7 flex flex-wrap gap-2">
          {([
            ['ALL', 'All claims'],
            ['LOST', 'Lost reports'],
            ['FOUND', 'Found reports'],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              className={`rounded-full px-4 py-1.5 text-sm font-medium ring-1 ring-inset transition ${
                filter === value
                  ? 'bg-slate-900 text-white ring-slate-900'
                  : 'bg-white text-slate-600 ring-slate-300 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {error && <p className="mt-5 text-sm text-red-600">{error}</p>}

        {loading ? (
          <div className="mt-6 space-y-4">
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="h-44 animate-pulse rounded-lg border border-slate-200 bg-white" />
            ))}
          </div>
        ) : visibleClaims.length === 0 ? (
          <div className="mt-6">
            <EmptyState
              title={claims.length === 0 ? 'No claims yet' : 'No matching claims'}
              message={
                claims.length === 0
                  ? 'Claims you submit on lost or found reports will appear here.'
                  : 'Try switching to another report type.'
              }
              action={
                claims.length === 0 ? (
                  <Link to="/browse"><Button>Browse reports</Button></Link>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            {visibleClaims.map((claim) => {
              const item = typeof claim.item === 'object' ? claim.item : null;
              return (
                <article key={claim._id} className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={claimBadgeStatus(claim.status)} />
                        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                          {claim.status}
                        </span>
                        {item && (
                          <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                            {item.type === 'LOST' ? 'Lost report' : 'Found report'}
                          </span>
                        )}
                      </div>
                      <h2 className="mt-3 text-lg font-semibold text-slate-950">
                        {item?.title || 'Report no longer available'}
                      </h2>
                      {item && <p className="mt-1 text-sm text-slate-500">{item.category} · {item.location}</p>}
                    </div>
                    {item && (
                      <Link to={`/items/${item._id}`}>
                        <Button variant="secondary">View report</Button>
                      </Link>
                    )}
                  </div>

                  <dl className="mt-5 grid gap-4 border-t border-slate-100 pt-4 text-sm sm:grid-cols-2">
                    <div><dt className="text-slate-500">Claimant name</dt><dd className="mt-1 font-medium text-slate-900">{claim.studentName}</dd></div>
                    <div><dt className="text-slate-500">Contact number</dt><dd className="mt-1 font-medium text-slate-900">{claim.contactNumber}</dd></div>
                    {claim.rollNumber && <div><dt className="text-slate-500">Roll number</dt><dd className="mt-1 font-medium text-slate-900">{claim.rollNumber}</dd></div>}
                    {claim.studyYear && <div><dt className="text-slate-500">Study year</dt><dd className="mt-1 font-medium text-slate-900">{claim.studyYear}</dd></div>}
                    <div><dt className="text-slate-500">Submitted</dt><dd className="mt-1 font-medium text-slate-900">{formatDate(claim.createdAt)}</dd></div>
                  </dl>

                  {claim.message && <p className="mt-4 rounded-md bg-slate-50 p-3 text-sm text-slate-700">{claim.message}</p>}
                  {claim.decisionNote && <p className="mt-3 text-sm text-rose-600">Decision note: {claim.decisionNote}</p>}
                  {claim.verificationAnswer && <p className="mt-3 text-sm text-slate-600">Your answer to the ownership question: <strong>{claim.verificationAnswer}</strong></p>}

                  {claim.status === 'ACCEPTED' && claim.pickupCode && !claim.completedAt && (
                    <PickupCode code={claim.pickupCode} atDesk={item?.custody === 'AT_DESK'} />
                  )}
                  {claim.completedAt && (
                    <p className="mt-4 rounded-md bg-emerald-50 p-3 text-sm text-emerald-800">Handed over on {formatDate(claim.completedAt)}.</p>
                  )}
                  {item && (claim.status === 'PENDING' || (claim.status === 'ACCEPTED' && !claim.completedAt)) && (
                    <ClaimThread claimId={claim._id} currentUserId={user?.id} canPost />
                  )}

                  {claim.status === 'PENDING' && (
                    <div className="mt-5 border-t border-slate-100 pt-4">
                      <Button
                        type="button"
                        variant="secondary"
                        loading={withdrawingId === claim._id}
                        onClick={() => void handleWithdraw(claim)}
                        className="border-red-200 text-red-700 hover:bg-red-50"
                      >
                        Withdraw claim
                      </Button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
};

export default MyClaims;
