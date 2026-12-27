import { useState } from 'react';
import { getCorrections } from '../../api/desk';
import { decideCorrection } from '../../api/review';
import { formatDateTime } from '../../custody/format';
import { useLoad } from '../../hooks/useLoad';
import type { Correction } from '../../types/custody';
import Button from '../common/Button';
import EmptyState from '../common/EmptyState';
import LoadState from '../common/LoadState';
import ReasonDialog from '../common/ReasonDialog';
import CorrectionChanges from '../desk/CorrectionChanges';

/** Corrections guards asked for. */
const Corrections = () => {
  const { data, error, loading, reload } = useLoad(() => getCorrections(true));
  const [deciding, setDeciding] = useState<{ correction: Correction; approve: boolean } | null>(null);
  return (
    <LoadState loading={loading} error={error} onRetry={() => void reload()}>
      {data?.length ? (
        <ul className="space-y-3">
          {data.map((correction) => (
            <li key={correction.id} className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="font-semibold text-slate-950">Item {correction.item?.tag}: {correction.item?.title}</h2>
              <p className="mb-3 mt-1 text-sm text-slate-600">Asked by {correction.asker?.name ?? 'someone who has left'}, {formatDateTime(correction.asked_at)}: {correction.reason}</p>
              <CorrectionChanges correction={correction} />
              <div className="mt-4 flex gap-2">
                <Button type="button" onClick={() => setDeciding({ correction, approve: true })}>Approve</Button>
                <Button type="button" variant="secondary" onClick={() => setDeciding({ correction, approve: false })}>Refuse</Button>
              </div>
            </li>
          ))}
        </ul>
      ) : <EmptyState icon="check" title="No corrections waiting" message="When a guard asks to correct an item, it appears here." />}
      {deciding && (
        <ReasonDialog title={`${deciding.approve ? 'Approve' : 'Refuse'} the correction`} note="The guard sees this reason." confirmLabel={deciding.approve ? 'Approve' : 'Refuse'}
          onClose={() => setDeciding(null)} onConfirm={async (reason) => { await decideCorrection(deciding.correction.id, deciding.approve, reason); await reload(); }} />
      )}
    </LoadState>
  );
};

export default Corrections;
