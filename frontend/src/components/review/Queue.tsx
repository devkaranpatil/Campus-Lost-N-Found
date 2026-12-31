import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getReviewQueue } from '../../api/review';
import { formatDate, formatDateTime } from '../../custody/format';
import { caseState, type CaseState } from '../../custody/states';
import { useLiveUpdates } from '../../hooks/useLiveUpdates';
import { useLoad } from '../../hooks/useLoad';
import type { QueueEntry } from '../../types/custody';
import EmptyState from '../common/EmptyState';
import Icon from '../common/Icon';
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

  const table = (entries: QueueEntry[]) => (
    <div className="list-panel">
      <div className="record-head record--case" aria-hidden="true"><span>Lost item</span><span>Lost at</span><span>Lost on</span><span>Last change</span></div>
      <ul>
        {entries.map((entry) => (
          <li key={entry.id}>
            <Link to={`${basePath}/cases/${entry.id}`} className="record-row record--case text-sm">
              <span className="record-main">
                <strong>{entry.title}</strong>
                <span className="record-sub">{entry.category}{entry.appealed && <span className="value-tag">Appeal</span>}</span>
                {entry.principal_because && <span className="record-why">{entry.principal_because}</span>}
              </span>
              <span className="record-cell">{entry.location}</span>
              <span className="record-cell"><span className="record-label">Lost </span>{formatDate(entry.lost_on)}</span>
              <span className="record-cell"><span className="record-label">Last change </span>{formatDateTime(entry.updated_at)}</span>
              <Icon name="chevron-down" size={18} className="record-chevron record-chevron--go" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <>
      {closed && <p className="mb-4 text-sm text-slate-600">These closed by themselves because nothing matched. They reopen if a matching item is logged. If you recognise an item, open the request and link it. The newest 200 are listed; search to find older ones.</p>}
      {(closed || typed || search || (data?.length ?? 0) > 8) && <input type="search" aria-label="Search requests" placeholder="Search requests" className="form-control mb-5 w-full" value={typed} onChange={(event) => setTyped(event.target.value)} />}
      <RefreshError message={refreshError} onRetry={() => void reload()} />
      <LoadState loading={loading} error={error} onRetry={() => void reload()}>
        {shown.length === 0 ? <EmptyState icon="check" title={search ? 'No requests found' : 'Nothing waiting'} message={search ? 'Try another word.' : 'New cases appear here as they arrive.'} />
          : closed ? table(shown)
          : order.map((state) => {
            const group = shown.filter((entry) => entry.state === state);
            return group.length > 0 && (
              <section key={state} className="mb-7">
                <h2 className="group-title"><StateBadge label={TITLES[state] ?? caseState(state).label} tone={caseState(state).tone} /> <span>{group.length}</span></h2>
                {table(group)}
              </section>
            );
          })}
      </LoadState>
    </>
  );
};

export default Queue;
