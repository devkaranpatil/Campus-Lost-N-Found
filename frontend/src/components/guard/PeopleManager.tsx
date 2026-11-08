import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { getUserHistoryRequest, listUsersRequest, setUserRoleRequest, setUserSuspensionRequest } from '../../api/admin';
import { useAuth } from '../../hooks/useAuth';
import type { ManagedUser, UserHistory } from '../../types/admin';
import { getErrorMessage } from '../../utils/getErrorMessage';
import Button from '../common/Button';

const formatDate = (value?: string) =>
  value ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value)) : '—';

/** Find students, see their claim history, promote guards and suspend abusers. */
const PeopleManager = () => {
  const { user: me } = useAuth();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'guards' | 'suspended'>('all');
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [history, setHistory] = useState<UserHistory | null>(null);

  const load = useCallback(async (nextPage: number, term: string, view: typeof filter) => {
    setLoading(true);
    setError('');
    try {
      const result = await listUsersRequest({
        search: term || undefined,
        role: view === 'guards' ? 'ADMIN' : undefined,
        status: view === 'suspended' ? 'suspended' : undefined,
        page: nextPage,
      });
      setUsers((current) => (nextPage === 1 ? result.users : [...current, ...result.users]));
      setPage(result.page);
      setTotalPages(result.totalPages);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load accounts'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(1, '', 'all');
  }, [load]);

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    void load(1, search.trim(), filter);
  };

  const replaceUser = (updated: ManagedUser) =>
    setUsers((current) => current.map((entry) => (entry.id === updated.id ? { ...entry, ...updated } : entry)));

  const changeRole = async (target: ManagedUser) => {
    const role = target.role === 'ADMIN' ? 'USER' : 'ADMIN';
    if (!window.confirm(role === 'ADMIN' ? `Give ${target.name} guard access?` : `Remove guard access from ${target.name}?`)) return;
    setBusyId(target.id);
    try {
      replaceUser(await setUserRoleRequest(target.id, role));
    } catch (err) {
      setError(getErrorMessage(err, 'Could not change the role'));
    } finally {
      setBusyId('');
    }
  };

  const toggleSuspension = async (target: ManagedUser) => {
    let reason: string | undefined;
    if (!target.suspendedAt) {
      const answer = window.prompt(`Suspend ${target.name}? They are signed out and their pending claims are withdrawn. Reason (shown to them):`, '');
      if (answer === null) return;
      reason = answer || undefined;
    }
    setBusyId(target.id);
    try {
      replaceUser(await setUserSuspensionRequest(target.id, !target.suspendedAt, reason));
    } catch (err) {
      setError(getErrorMessage(err, 'Could not update the account'));
    } finally {
      setBusyId('');
    }
  };

  const openHistory = async (target: ManagedUser) => {
    setBusyId(target.id);
    try {
      setHistory(await getUserHistoryRequest(target.id));
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load history'));
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="mt-6 space-y-4">
      <form onSubmit={submitSearch} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by name or email" aria-label="Search accounts" className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        <select value={filter} onChange={(event) => { const view = event.target.value as typeof filter; setFilter(view); void load(1, search.trim(), view); }} aria-label="Show" className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
          <option value="all">Everyone</option>
          <option value="guards">Guards</option>
          <option value="suspended">Suspended</option>
        </select>
        <Button type="submit" loading={loading}>Search</Button>
      </form>
      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
            <tr><th className="px-4 py-3">Account</th><th className="px-4 py-3">Role</th><th className="px-4 py-3 text-right">Reports</th><th className="px-4 py-3 text-right">Claims (rejected)</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Actions</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.map((entry) => {
              const isMe = entry.id === me?.id;
              return (
                <tr key={entry.id}>
                  <td className="px-4 py-3"><p className="font-medium text-slate-950">{entry.name}{isMe ? ' (you)' : ''}</p><p className="text-slate-500">{entry.email}</p><p className="text-xs text-slate-400">Joined {formatDate(entry.createdAt)}{entry.emailVerified ? '' : ' · unverified'}</p></td>
                  <td className="px-4 py-3 text-slate-700">{entry.role === 'ADMIN' ? 'Guard' : 'Student'}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{entry.reports ?? '—'}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{entry.claims ?? '—'}{entry.rejectedClaims ? ` (${entry.rejectedClaims})` : ''}</td>
                  <td className="px-4 py-3">{entry.suspendedAt ? <span className="text-red-700" title={entry.suspendedReason}>Suspended {formatDate(entry.suspendedAt)}</span> : <span className="text-emerald-700">Active</span>}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-2">
                      <Button variant="quiet" loading={busyId === entry.id} onClick={() => void openHistory(entry)}>History</Button>
                      {!isMe && !entry.suspendedAt && <Button variant="secondary" loading={busyId === entry.id} onClick={() => void changeRole(entry)}>{entry.role === 'ADMIN' ? 'Make student' : 'Make guard'}</Button>}
                      {!isMe && entry.role !== 'ADMIN' && <Button variant="secondary" loading={busyId === entry.id} onClick={() => void toggleSuspension(entry)} className={entry.suspendedAt ? '' : 'border-red-200 text-red-700 hover:bg-red-50'}>{entry.suspendedAt ? 'Reinstate' : 'Suspend'}</Button>}
                    </div>
                  </td>
                </tr>
              );
            })}
            {!loading && users.length === 0 && <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">No accounts match.</td></tr>}
          </tbody>
        </table>
      </div>
      {page < totalPages && <div className="flex justify-center"><Button variant="secondary" loading={loading} onClick={() => void load(page + 1, search.trim(), filter)}>Load more</Button></div>}

      {history && (
        <div className="rounded-lg border border-slate-300 bg-white p-5 shadow-sm" role="region" aria-label={`History for ${history.user.name}`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-950">{history.user.name}</h3>
              <p className="text-sm text-slate-500">{history.user.email} · {history.reports.length} reports · {history.claims.length} claims · {history.flagsFiled} posts flagged</p>
            </div>
            <button type="button" onClick={() => setHistory(null)} className="text-sm font-medium text-slate-500 hover:text-slate-900">Close</button>
          </div>
          <h4 className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">Claims</h4>
          <ul className="mt-2 divide-y divide-slate-100 text-sm">
            {history.claims.length === 0 && <li className="py-2 text-slate-500">No claims.</li>}
            {history.claims.map((claim) => (
              <li key={claim._id} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="text-slate-800">{claim.item?.title || 'Deleted report'}</span>
                <span className="text-slate-500">{claim.status}{claim.decisionNote ? ` · ${claim.decisionNote}` : ''} · {formatDate(claim.createdAt)}</span>
              </li>
            ))}
          </ul>
          <h4 className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">Reports</h4>
          <ul className="mt-2 divide-y divide-slate-100 text-sm">
            {history.reports.length === 0 && <li className="py-2 text-slate-500">No reports.</li>}
            {history.reports.map((report) => (
              <li key={report._id} className="flex flex-wrap justify-between gap-2 py-2"><span className="text-slate-800">{report.title}</span><span className="text-slate-500">{report.type} · {report.status} · {formatDate(report.createdAt)}</span></li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export default PeopleManager;
