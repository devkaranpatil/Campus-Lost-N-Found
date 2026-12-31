import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getLog, getWholeLog, LOG_PAGE, verifyLog } from '../../api/oversight';
import { downloadFile, toCsv } from '../../custody/csv';
import { today } from '../../custody/format';
import { useLoad } from '../../hooks/useLoad';
import { getErrorMessage } from '../../utils/getErrorMessage';
import Button from '../common/Button';
import LoadState from '../common/LoadState';
import Pager from '../common/Pager';
import Panel from '../common/Panel';
import EventList from './EventList';

const UUID = /^[0-9a-f-]{36}$/i;

/** The permanent log: read it, check its chain, and keep a copy elsewhere. */
const LogView = () => {
  const [params, setParams] = useSearchParams();
  const asked = params.get('about') ?? '';
  const about = UUID.test(asked) ? asked : undefined;
  const [role, setRole] = useState('');
  const [page, setPage] = useState(1);
  const [withViews, setWithViews] = useState(false);
  const [message, setMessage] = useState({ text: '', bad: false });
  const [busy, setBusy] = useState('');
  const { data, error, loading, reload } = useLoad(() => getLog({ page, role, targetId: about, withViews }), `${page}|${role}|${about}|${withViews}`);

  const run = async (name: string, step: () => Promise<{ text: string; bad: boolean }>) => {
    setBusy(name);
    try { setMessage(await step()); } catch (err) { setMessage({ text: getErrorMessage(err, 'That did not work'), bad: true }); } finally { setBusy(''); }
  };
  const check = async () => {
    const result = await verifyLog();
    return result.ok ? { text: `All ${result.checked} entries are intact. Latest hash: ${result.latest_hash}`, bad: false }
      : { text: `The log was changed at entry ${result.broken_at}. The ${result.checked} entries before it are intact.`, bad: true };
  };
  const save = async () => {
    const entries = await getWholeLog();
    const last = entries.at(-1);
    downloadFile(`refound-log-${today()}.csv`, 'text/csv', toCsv(
      ['id', 'created_at', 'actor_name', 'actor_role', 'actor_id', 'action', 'target_type', 'target_id', 'reason', 'old_values', 'new_values', 'prev_hash', 'hash'], entries));
    return { text: `Saved ${entries.length} entries. Latest hash: ${last?.hash ?? 'none'}. Keep the file somewhere outside this system.`, bad: false };
  };

  return (
    <Panel note="Nobody can change or delete an entry. Check the chain now and then, and keep an exported copy outside this system: that copy is what proves the log was not rewritten.">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" loading={busy === 'check'} onClick={() => void run('check', check)}>Check the log</Button>
        <Button type="button" variant="secondary" loading={busy === 'save'} onClick={() => void run('save', save)}>Export</Button>
        <select aria-label="Whose entries" className="form-control basis-44" value={role} onChange={(event) => { setRole(event.target.value); setPage(1); }}>
          <option value="">Everyone</option><option value="GUARD">Guards</option><option value="ADMIN">Admins</option><option value="PRINCIPAL">Principal</option><option value="STUDENT">Students</option><option value="SYSTEM">System</option>
        </select>
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={withViews} onChange={(event) => { setWithViews(event.target.checked); setPage(1); }} /> Show when cases were opened</label>
        {about && <Button type="button" variant="quiet" onClick={() => { setPage(1); setParams({ tab: 'log' }); }}>Show all entries</Button>}
      </div>
      {message.text && <p role="status" className={`mb-4 break-all text-sm font-medium ${message.bad ? 'text-red-700' : 'text-emerald-700'}`}>{message.text}</p>}
      <LoadState loading={loading} error={error} onRetry={() => void reload()}>
        {data?.entries.length ? <EventList events={data.entries} /> : <p className="text-sm text-slate-600">No entries.</p>}
        <Pager page={page} pages={Math.ceil((data?.total ?? 0) / LOG_PAGE)} onChange={setPage} />
      </LoadState>
    </Panel>
  );
};

export default LogView;
