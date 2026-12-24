import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { traceItem } from '../../api/oversight';
import { caseState, itemState } from '../../custody/states';
import { useLoad } from '../../hooks/useLoad';
import Button from '../common/Button';
import LoadState from '../common/LoadState';
import Panel from '../common/Panel';
import PrivatePhotos from '../common/PrivatePhotos';
import StateBadge from '../common/StateBadge';
import EventList from './EventList';

/** Follows one item from intake to handover. */
const TraceItem = () => {
  const [params, setParams] = useSearchParams();
  const tag = Number(params.get('tag')) || 0;
  const [typed, setTyped] = useState(tag ? String(tag) : '');
  const { data, error, loading, reload } = useLoad(async () => (tag ? { trace: await traceItem(tag) } : { trace: undefined }), String(tag));
  const trace = data?.trace;
  const search = (event: FormEvent) => { event.preventDefault(); setParams({ tab: 'trace', tag: typed.trim() }); };
  return (
    <div className="space-y-5">
      <Panel title="Trace an item" note="Everything recorded about it, with names, times and reasons.">
        <form onSubmit={search} className="flex flex-wrap items-end gap-3">
          <div className="form-field min-w-0 flex-1 basis-40"><label htmlFor="trace-tag">Item tag</label><input id="trace-tag" inputMode="numeric" pattern="[0-9]+" title="The number on the label" required maxLength={12} value={typed} onChange={(event) => setTyped(event.target.value)} /></div>
          <Button type="submit">Trace</Button>
        </form>
      </Panel>
      <LoadState loading={loading} error={error} onRetry={() => void reload()}>
        {trace === null && <p className="text-sm text-slate-700" role="status">No item has tag {tag}.</p>}
        {trace && (
          <div className="grid items-start gap-5 lg:grid-cols-2">
            <Panel title={`${trace.item.tag} · ${trace.item.title}`}>
              <StateBadge {...itemState(trace.item.state)} />
              <div className="mt-4"><PrivatePhotos photos={trace.photos} alt={trace.item.title} /></div>
              <dl className="mt-4 space-y-2 text-sm text-slate-700">
                <div><dt className="font-semibold">Description</dt><dd className="break-words">{trace.description}</dd></div>
                <div><dt className="font-semibold">Marks</dt><dd className="break-words">{trace.marks || 'None recorded'}</dd></div>
                <div><dt className="font-semibold">Found</dt><dd>{trace.item.location}</dd></div>
                <div><dt className="font-semibold">Handed in by</dt><dd>{trace.finder?.name || 'Not recorded'}{trace.finder?.contact ? `, ${trace.finder.contact}` : ''}</dd></div>
                {trace.item.collector_name && <div><dt className="font-semibold">Given to</dt><dd>{trace.item.collector_name} ({trace.item.collector_roll})</dd></div>}
              </dl>
              {trace.requests.length > 0 && (
                <ul className="mt-4 space-y-1 text-sm">
                  {trace.requests.map((request) => <li key={request.id}><Link className="underline" to={`/principal/cases/${request.id}`}>{request.student_name}: {request.title}</Link> ({caseState(request.state).label.toLowerCase()})</li>)}
                </ul>
              )}
            </Panel>
            <Panel title="What happened"><EventList events={trace.events} /></Panel>
          </div>
        )}
      </LoadState>
    </div>
  );
};

export default TraceItem;
