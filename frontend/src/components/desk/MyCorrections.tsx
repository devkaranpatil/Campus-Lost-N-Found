import { getCorrections } from '../../api/desk';
import { formatDateTime } from '../../custody/format';
import { useLoad } from '../../hooks/useLoad';
import EmptyState from '../common/EmptyState';
import LoadState from '../common/LoadState';
import StateBadge from '../common/StateBadge';
import CorrectionChanges from './CorrectionChanges';

const STATUS = { PENDING: ['Waiting for an admin', 'open'], APPROVED: ['Approved', 'ready'], REFUSED: ['Refused', 'problem'] } as const;

const MyCorrections = () => {
  const { data, error, loading, reload } = useLoad(() => getCorrections());
  return (
    <LoadState loading={loading} error={error} onRetry={() => void reload()}>
      {data?.length ? (
        <ul className="space-y-3">
          {data.map((correction) => (
            <li key={correction.id} className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <strong className="text-slate-950">Item {correction.item?.tag}</strong>
                <StateBadge label={STATUS[correction.status][0]} tone={STATUS[correction.status][1]} />
                <span className="text-sm text-slate-500">{formatDateTime(correction.asked_at)}</span>
              </div>
              <CorrectionChanges correction={correction} />
              <p className="mt-3 text-sm text-slate-600">Your reason: {correction.reason}</p>
              {correction.decision_reason && <p className="mt-1 text-sm text-slate-600">Admin's reason: {correction.decision_reason}</p>}
            </li>
          ))}
        </ul>
      ) : <EmptyState icon="clipboard" title="No corrections" message="Spotted a mistake in an item? Open it under Items held and ask for a correction." />}
    </LoadState>
  );
};

export default MyCorrections;
