import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getReviewQueue } from '../../api/review';
import { formatDate, formatDateTime } from '../../custody/format';
import { caseState, type CaseState } from '../../custody/states';
import { useLiveUpdates } from '../../hooks/useLiveUpdates';
import { useLoad } from '../../hooks/useLoad';
import type { QueueEntry } from '../../types/custody';
import EmptyState from '../common/EmptyState';
import LoadState from '../common/LoadState';
import RefreshError from '../common/RefreshError';
import StateBadge from '../common/StateBadge';

const TITLES: Partial<Record<CaseState, string>> = { ADMIN_REVIEW: 'With the admins', PRINCIPAL_REVIEW: 'With the principal', APPROVED: 'Waiting for collection' };

interface QueueProps {
  basePath: '/admin' | '/principal';
  /** Which group comes first for this reader. */
  order?: CaseState[];
  /** Requests that closed because nothing matched, for linking an item by hand. */
  closed?: boolean;
}

const Queue = ({ basePath, order = ['ADMIN_REVIEW', 'PRINCIPAL_REVIEW', 'APPROVED'], closed = false }: QueueProps) => {
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(typed.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [typed]);
  const { data, error, refreshError, loading, reload } = useLoad(() => getReviewQueue(closed, search), `${closed}|${search}`);
  useLiveUpdates((event) => { if (event?.event !== 'message') void reload(); });
  const shown = data ?? [];

  const row = (entry: QueueEntry) => (
    <li key={entry.id}>
      <Link to={`${basePath}/cases/${entry.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-slate-200 bg-white p-4 shadow-sm transition hover:border-slate-900">
        <span className="min-w-0 flex-1 basis-60">
          <strong className="block break-words text-slate-950">{entry.title}</strong>
          <span className="mt-1 block text-sm text-slate-600">{entry.category} · lost {formatDate(entry.lost_on)} · {entry.location}</span>
          {entry.principal_because && <span className="mt-1 block text-sm text-amber-700">{entry.principal_because}</span>}
          <span className="mt-1 block text-xs text-slate-500">Last change {formatDateTime(entry.updated_at)}</span>
        </span>
        {entry.appealed && <span className="status-badge status-badge--lost">Appeal</span>}
        <StateBadge {...caseState(entry.state)} />
      </Link>
    </li>
  );

  return (
    <>
      {closed && <p className="mb-4 text-sm text-slate-600">These closed by themselves because nothing matched. They reopen if a matching item is logged. If you recognise an item, open the request and link it. The newest 200 are listed; search to find older ones.</p>}
      {(closed || typed || search || (data?.length ?? 0) > 8) && <input type="search" aria-label="Search requests" placeholder="Search requests" className="form-control mb-5 w-full" value={typed} onChange={(event) => setTyped(event.target.value)} />}
      <RefreshError message={refreshError} onRetry={() => void reload()} />
      <LoadState loading={loading} error={error} onRetry={() => void reload()}>
        {shown.length === 0 ? <EmptyState icon="check" title={search ? 'No requests found' : 'Nothing waiting'} message={search ? 'Try another word.' : 'New cases appear here as they arrive.'} />
          : closed ? <ul className="space-y-3">{shown.map(row)}</ul>
          : order.map((state) => {
            const group = shown.filter((entry) => entry.state === state);
            return group.length > 0 && (
              <section key={state} className="mb-7">
                <h2 className="mb-3 text-lg font-semibold text-slate-950">{TITLES[state]} ({group.length})</h2>
                <ul className="space-y-3">{group.map(row)}</ul>
              </section>
            );
          })}
      </LoadState>
    </>
  );
};

export default Queue;
