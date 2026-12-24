import { useCallback, useEffect, useState } from 'react';
import { getAuditLogRequest } from '../../api/admin';
import type { AuditEntry } from '../../types/admin';
import { getErrorMessage } from '../../utils/getErrorMessage';
import Button from '../common/Button';

const ACTION_LABELS: Record<string, string> = {
  ITEM_DELETED: 'Deleted report',
  ITEM_STATUS_CHANGED: 'Changed status',
  ITEM_RETURNED: 'Marked returned',
  ITEM_AT_DESK: 'Received at desk',
  ITEM_DISPOSED: 'Closed unclaimed item',
  CLAIM_ACCEPTED: 'Accepted claim',
  CLAIM_REJECTED: 'Rejected claim',
  HANDOVER_COMPLETED: 'Handover',
  REPORT_RESOLVED: 'Resolved flag',
  REPORT_DISMISSED: 'Dismissed flag',
  USER_ROLE_CHANGED: 'Changed role',
  USER_SUSPENDED: 'Suspended account',
  USER_REINSTATED: 'Reinstated account',
};

const formatDateTime = (value: string) =>
  new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(value));

/** Who deleted, resolved, reopened or handed over what - newest first. */
const ActivityLog = () => {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (nextPage: number) => {
    setLoading(true);
    try {
      const result = await getAuditLogRequest(nextPage);
      setEntries((current) => (nextPage === 1 ? result.entries : [...current, ...result.entries]));
      setPage(result.page);
      setTotalPages(result.totalPages);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load the activity log'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(1);
  }, [load]);

  return (
    <div className="mt-6">
      {error && <p className="mb-4 text-sm text-red-600">{error}</p>}
      {entries.length === 0 && !loading ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white px-6 py-12 text-center text-sm text-slate-500">No activity recorded yet.</div>
      ) : (
        <ol className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white shadow-sm">
          {entries.map((entry) => (
            <li key={entry._id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-3 text-sm">
              <time className="w-28 shrink-0 text-xs tabular-nums text-slate-500" dateTime={entry.createdAt}>{formatDateTime(entry.createdAt)}</time>
              <span className="w-36 shrink-0 font-medium text-slate-900">{ACTION_LABELS[entry.action] || entry.action}</span>
              <span className="min-w-0 flex-1 text-slate-700">{entry.summary}</span>
              <span className="text-xs text-slate-500">{entry.actor?.name || 'Deleted user'}{entry.actorRole === 'ADMIN' || entry.actorRole === 'GUARD' ? ' (guard)' : ''}</span>
            </li>
          ))}
        </ol>
      )}
      {page < totalPages && (
        <div className="mt-4 flex justify-center">
          <Button variant="secondary" loading={loading} onClick={() => void load(page + 1)}>Load older activity</Button>
        </div>
      )}
    </div>
  );
};

export default ActivityLog;
