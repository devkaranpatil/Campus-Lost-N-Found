import { Link } from 'react-router-dom';
import { getRedFlags } from '../../api/oversight';
import { useLoad } from '../../hooks/useLoad';
import type { RedFlag } from '../../types/custody';
import EmptyState from '../common/EmptyState';
import LoadState from '../common/LoadState';

const MEANING: Record<string, (count: number) => string> = {
  CODE_LOCKED: (n) => `The pickup code was locked after wrong tries${n > 1 ? `, ${n} times` : ''}.`,
  ITEM_MISSING: () => 'Not found during a stock count.',
  HIGH_VALUE_CORRECTED: (n) => `The record of this high-value item was corrected${n > 1 ? ` ${n} times` : ''}.`,
  MANY_CORRECTIONS: (n) => `Asked for ${n} corrections in 30 days.`,
  MANY_REQUESTS: (n) => `Sent ${n} requests in 60 days.`,
  SAME_PAIR: (n) => `This admin and guard were both involved in ${n} high-value releases.`,
};

/** Patterns worth a look. They never block anyone. */
const RedFlags = () => {
  const { data, error, loading, reload } = useLoad(getRedFlags);
  const link = (flag: RedFlag) => (flag.tag ? `/principal?tab=trace&tag=${flag.tag}` : `/principal?tab=log&about=${flag.target_id}`);
  return (
    <LoadState loading={loading} error={error} onRetry={() => void reload()}>
      {data?.length ? (
        <ul className="space-y-3">
          {data.map((flag) => (
            <li key={`${flag.kind}-${flag.target_id}-${flag.other_id}`} className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <span className="min-w-0 flex-1 basis-60 text-sm"><strong className="block break-words text-slate-950">{flag.subject}</strong><span className="text-slate-600">{MEANING[flag.kind]?.(flag.count) ?? flag.kind}</span></span>
              <Link to={link(flag)} className="text-link min-h-11">See the log entries</Link>
            </li>
          ))}
        </ul>
      ) : <EmptyState icon="check" title="Nothing unusual" message="Locked codes, missing items and unusual patterns appear here." />}
    </LoadState>
  );
};

export default RedFlags;
