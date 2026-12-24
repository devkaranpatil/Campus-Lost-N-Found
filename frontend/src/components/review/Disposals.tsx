import { useState } from 'react';
import { decideDisposal } from '../../api/oversight';
import { getDisposals } from '../../api/review';
import { formatDate, formatDateTime } from '../../custody/format';
import { useLoad } from '../../hooks/useLoad';
import type { Disposal } from '../../types/custody';
import Button from '../common/Button';
import EmptyState from '../common/EmptyState';
import LoadState from '../common/LoadState';
import ReasonDialog from '../common/ReasonDialog';

const Disposals = ({ canDecide = false }: { canDecide?: boolean }) => {
  const { data, error, loading, reload } = useLoad(getDisposals);
  const [deciding, setDeciding] = useState<{ disposal: Disposal; approve: boolean } | null>(null);
  return (
    <LoadState loading={loading} error={error} onRetry={() => void reload()}>
      {data?.length ? (
        <ul className="space-y-3">
          {data.map((disposal) => (
            <li key={disposal.id} className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-semibold text-slate-950">Item {disposal.item?.tag}: {disposal.item?.title}</h2>
                <span className={`status-badge status-badge--${disposal.approved === null ? 'claimed' : disposal.approved ? 'open' : 'rejected'}`}>{disposal.approved === null ? 'Waiting for the principal' : disposal.approved ? 'Approved' : 'Refused'}</span>
              </div>
              <p className="mt-2 text-sm text-slate-700">{disposal.outcome === 'DONATED' ? 'Donate to' : 'Dispose of through'} {disposal.recipient}</p>
              <p className="mt-1 text-sm text-slate-600">{disposal.item && `Held since ${formatDate(disposal.item.received_at)}. `}Proposed by {disposal.proposer?.name ?? 'someone who has left'}, {formatDateTime(disposal.proposed_at)}: {disposal.reason}</p>
              {disposal.decision_reason && <p className="mt-1 text-sm text-slate-600">Decision: {disposal.decision_reason}</p>}
              {canDecide && disposal.approved === null && (
                <div className="mt-4 flex gap-2">
                  <Button type="button" onClick={() => setDeciding({ disposal, approve: true })}>Approve</Button>
                  <Button type="button" variant="secondary" onClick={() => setDeciding({ disposal, approve: false })}>Refuse</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : <EmptyState icon="box" title="No disposals" message="Items unclaimed for long enough can be proposed for donation or disposal from the Items list." />}
      {deciding && (
        <ReasonDialog title={`${deciding.approve ? 'Approve' : 'Refuse'} disposal of item ${deciding.disposal.item?.tag}`} note={deciding.approve ? 'The item can then leave the desk for good.' : 'The item stays at the desk.'} confirmLabel={deciding.approve ? 'Approve' : 'Refuse'}
          onClose={() => setDeciding(null)} onConfirm={async (reason) => { await decideDisposal(deciding.disposal.id, deciding.approve, reason); await reload(); }} />
      )}
    </LoadState>
  );
};

export default Disposals;
