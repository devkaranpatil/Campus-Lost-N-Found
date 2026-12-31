import { useEffect, useState, type ReactNode } from 'react';
import { getPeople, getPersonHistory, setSuspended } from '../../api/review';
import { formatDate } from '../../custody/format';
import { roleLabel } from '../../custody/roles';
import { caseState } from '../../custody/states';
import { useLoad } from '../../hooks/useLoad';
import type { Person } from '../../types/custody';
import Button from '../common/Button';
import EmptyState from '../common/EmptyState';
import LoadState from '../common/LoadState';
import Pager from '../common/Pager';
import ReasonDialog from '../common/ReasonDialog';
import StateBadge from '../common/StateBadge';

const History = ({ userId }: { userId: string }) => {
  const { data, error } = useLoad(() => getPersonHistory(userId), userId);
  if (error) return <p className="text-red-600">{error}</p>;
  if (!data) return <p className="text-slate-500">Loading…</p>;
  if (data.length === 0) return <p className="text-slate-500">No requests.</p>;
  return <ul className="space-y-1">{data.map((request) => <li key={request.id} className="text-slate-700">{request.title}: {caseState(request.state).label.toLowerCase()}</li>)}</ul>;
};

interface PeopleProps {
  /** STUDENT, STAFF, or both when left out. */
  role?: 'STUDENT' | 'STAFF';
  /** The principal can also suspend staff. */
  canSuspendStaff?: boolean;
  myId?: string;
  actions?: (person: Person, reload: () => void) => ReactNode;
}

const People = ({ role, canSuspendStaff = false, myId, actions }: PeopleProps) => {
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [suspendedOnly, setSuspendedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [changing, setChanging] = useState<Person | null>(null);
  const [historyOf, setHistoryOf] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => { setSearch(typed.trim()); setPage(1); }, 300);
    return () => window.clearTimeout(timer);
  }, [typed]);
  const { data, error, loading, reload } = useLoad(() => getPeople({ search, role: role ?? null, suspendedOnly, page }), `${role}|${search}|${suspendedOnly}|${page}`);

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-4">
        <input type="search" aria-label="Search by name or email" placeholder="Name or email" className="form-control min-w-0 flex-1 basis-60" value={typed} onChange={(event) => setTyped(event.target.value)} />
        <label className="flex min-h-11 items-center gap-2 text-sm text-slate-800"><input type="checkbox" className="h-5 w-5" checked={suspendedOnly} onChange={(event) => { setSuspendedOnly(event.target.checked); setPage(1); }} /> Suspended only</label>
      </div>
      <LoadState loading={loading} error={error} onRetry={() => void reload()}>
        {data?.users.length ? (
          <ul className="list-panel">
            {data.users.map((person) => (
              <li key={person.id} className="px-5 py-4" data-testid={`person-${person.email}`}>
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1 basis-60 text-sm">
                    <strong className="break-words text-base text-slate-950">{person.name}</strong>
                    {person.suspended_at && <span className="ml-3 inline-block"><StateBadge label="Suspended" tone="problem" /></span>}
                    <p className="break-all text-slate-600">{person.email}</p>
                    <p className="mt-1 text-slate-600">{roleLabel(person.role)} · joined {formatDate(person.created_at)}{person.role === 'STUDENT' && ` · ${person.requests} request${person.requests === 1 ? '' : 's'}, ${person.rejected_requests} rejected`}</p>
                    {person.suspended_reason && <p className="mt-1 text-slate-700">Reason: {person.suspended_reason}</p>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {person.requests > 0 && <Button type="button" variant="quiet" aria-expanded={historyOf === person.id} onClick={() => setHistoryOf(historyOf === person.id ? '' : person.id)}>History</Button>}
                    {person.id !== myId && (person.role === 'STUDENT' || canSuspendStaff) && <Button type="button" variant="secondary" onClick={() => setChanging(person)}>{person.suspended_at ? 'Reinstate' : 'Suspend'}</Button>}
                    {actions?.(person, () => void reload())}
                  </div>
                </div>
                {historyOf === person.id && <div className="mt-3 border-t border-slate-100 pt-3 text-sm"><History userId={person.id} /></div>}
              </li>
            ))}
          </ul>
        ) : <EmptyState icon="users" title="Nobody found" message="Try another name or email." />}
        <Pager page={page} pages={data?.total_pages ?? 1} onChange={setPage} />
      </LoadState>
      {changing && (
        <ReasonDialog title={`${changing.suspended_at ? 'Reinstate' : 'Suspend'} ${changing.name}`} confirmLabel={changing.suspended_at ? 'Reinstate' : 'Suspend'}
          note={changing.suspended_at ? 'They can use Refound again.' : 'Their open requests are closed, any reserved item is released, and they see this reason.'}
          onClose={() => setChanging(null)} onConfirm={async (reason) => { await setSuspended(changing.id, !changing.suspended_at, reason); await reload(); }} />
      )}
    </div>
  );
};

export default People;
