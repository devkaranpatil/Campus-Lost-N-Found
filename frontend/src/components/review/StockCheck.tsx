import { useState } from 'react';
import { finishCount, getCountLines, getOpenCount, getPastCounts, markCounted, startCount } from '../../api/review';
import { formatDateTime } from '../../custody/format';
import { useLoad } from '../../hooks/useLoad';
import { getErrorMessage } from '../../utils/getErrorMessage';
import Button from '../common/Button';
import LoadState from '../common/LoadState';
import Panel from '../common/Panel';
import ReasonDialog from '../common/ReasonDialog';

const STILL_HERE = ['HELD', 'RESERVED', 'DISPOSAL_PROPOSED'];

/** Checks every item on the shelf against the records. */
const StockCheck = () => {
  const { data, error, loading, reload } = useLoad(async () => {
    const [open, past] = await Promise.all([getOpenCount(), getPastCounts()]);
    return { open, past, lines: open ? await getCountLines(open.id) : [] };
  });
  const [finishing, setFinishing] = useState(false);
  const [problem, setProblem] = useState('');
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState('');

  const run = async (key: string, step: () => Promise<unknown>) => {
    setBusy(key);
    setProblem('');
    try { await step(); await reload(); } catch (err) { setProblem(getErrorMessage(err, 'That was not saved')); } finally { setBusy(''); }
  };
  // Items handed over during the count need no answer.
  const lines = data?.lines.filter((line) => STILL_HERE.includes(line.item.state)) ?? [];
  const left = lines.filter((line) => line.present === null).length;
  const missing = lines.filter((line) => line.present === false).length;

  return (
    <LoadState loading={loading} error={error} onRetry={() => void reload()}>
      {problem && <p className="app-error mb-4" role="alert">{problem}</p>}
      {result && <p className="mb-4 text-sm font-medium text-emerald-700" role="status">{result}</p>}
      {data?.open ? (
        <Panel title="Count in progress" note={`Started ${formatDateTime(data.open.started_at)}. ${left ? `${left} of ${lines.length} left to check.` : 'Every item is marked.'}`}>
          <ul className="divide-y divide-slate-100">
            {lines.map((line) => (
              <li key={line.item_id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="min-w-0 flex-1 basis-48 text-sm"><strong className="text-slate-950">{line.item.tag} · {line.item.title}</strong><span className="block text-slate-600">{line.item.category}</span></span>
                <span className="flex gap-2" role="group" aria-label={`Item ${line.item.tag}`}>
                  <Button type="button" variant={line.present === true ? 'primary' : 'secondary'} aria-pressed={line.present === true} disabled={busy === line.item_id} onClick={() => void run(line.item_id, () => markCounted(data.open!.id, line.item_id, true))}>Present</Button>
                  <Button type="button" variant={line.present === false ? 'primary' : 'secondary'} aria-pressed={line.present === false} disabled={busy === line.item_id} onClick={() => void run(line.item_id, () => markCounted(data.open!.id, line.item_id, false))}>Missing</Button>
                </span>
              </li>
            ))}
          </ul>
          <Button type="button" className="mt-4" disabled={left > 0} onClick={() => setFinishing(true)}>Finish count</Button>
        </Panel>
      ) : (
        <Panel title="Stock count" note="Lists every item that should be at the desk, so you can check each one by its tag.">
          <Button type="button" loading={busy === 'start'} onClick={() => { setResult(''); void run('start', startCount); }}>Start a count</Button>
          {data && data.past.length > 0 && <p className="mt-4 text-sm text-slate-600">Last count finished {formatDateTime(data.past[0].finished_at!)}.</p>}
        </Panel>
      )}
      {finishing && data?.open && (
        <ReasonDialog title="Finish this count?" note={missing ? `${missing} item${missing === 1 ? '' : 's'} will be recorded as missing and the principal will be told.` : 'Every item is present.'} confirmLabel="Finish count" withoutReason
          onClose={() => setFinishing(false)} onConfirm={async () => {
            const done = await finishCount(data.open!.id);
            setResult(done.missing ? `Count finished. ${done.missing} missing.` : 'Count finished. Nothing is missing.');
            await reload();
          }} />
      )}
    </LoadState>
  );
};

export default StockCheck;
