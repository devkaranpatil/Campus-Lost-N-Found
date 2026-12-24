import { useState } from 'react';
import { EARLIER_PAGE, getHeldClaims, getOldActions, getOldReports, type OldClaim } from '../api/earlier';
import EmptyState from '../components/common/EmptyState';
import LoadState from '../components/common/LoadState';
import PageHeader from '../components/common/PageHeader';
import Pager from '../components/common/Pager';
import Panel from '../components/common/Panel';
import PrivatePhotos from '../components/common/PrivatePhotos';
import Tabs from '../components/common/Tabs';
import { formatDate, formatDateTime } from '../custody/format';
import { actionLabel } from '../custody/states';
import { useAuth } from '../hooks/useAuth';
import { useLoad } from '../hooks/useLoad';
import { useTab } from '../hooks/useTab';

const byDate = <T extends { created_at: string }>(rows: T[]) => [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at));

const Claim = ({ claim }: { claim: OldClaim }) => (
  <div className="mt-4 border-t border-slate-100 pt-3">
    <p className="font-semibold text-slate-900">Claim by {claim.student_name}: {actionLabel(claim.status)}</p>
    {claim.message && <p className="mt-1 break-words text-slate-700">{claim.message}</p>}
    {claim.decision_note && <p className="mt-1 break-words text-slate-700">Decision: {claim.decision_note}</p>}
    <ul className="mt-2 space-y-1">
      {byDate(claim.messages).map((message) => <li key={message.id} className="break-words text-slate-600"><strong>{message.sender_name}</strong> ({formatDateTime(message.created_at)}): {message.body}</li>)}
    </ul>
  </div>
);

const HeldClaims = () => {
  const { data } = useLoad(getHeldClaims);
  if (!data?.length) return null;
  return (
    <section className="mt-8">
      <h2 className="mb-1 text-lg font-semibold text-slate-950">Claims on items the college now holds</h2>
      <p className="mb-3 text-sm text-slate-600">To get one of these back, send a new request.</p>
      <ul className="space-y-3">
        {data.map((claim) => <li key={claim.id} className="rounded-lg border border-slate-200 bg-white p-5 text-sm shadow-sm"><h3 className="break-words text-base font-semibold text-slate-950">{claim.item_title}</h3><Claim claim={claim} /></li>)}
      </ul>
    </section>
  );
};

const OldReports = () => {
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useLoad(() => getOldReports(page), String(page));
  return (
    <LoadState loading={loading} error={error} onRetry={() => void reload()}>
      {data?.reports.length ? (
        <ul className="space-y-3">
          {data.reports.map((report) => (
            <li key={report.id} className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="break-words font-semibold text-slate-950">{report.type === 'LOST' ? 'Lost' : 'Found'}: {report.title}</h2>
              <p className="mt-1 text-sm text-slate-600">{report.category} · {report.location} · {formatDate(report.item_date)} · by {report.reporter_name} · {actionLabel(report.status)}</p>
              <details className="mt-2 text-sm">
                <summary className="cursor-pointer py-1 font-semibold text-slate-700">Details</summary>
                <p className="mt-2 whitespace-pre-wrap break-words text-slate-700">{report.description}</p>
                {report.item_images.length > 0 && (
                  <div className="mt-3"><PrivatePhotos alt={report.title} photos={[...report.item_images].sort((a, b) => a.position - b.position).map((image) => ({ bucket: 'campus-item-images', path: image.storage_path }))} /></div>
                )}
                {byDate(report.claims).map((claim) => <Claim key={claim.id} claim={claim} />)}
              </details>
            </li>
          ))}
        </ul>
      ) : <EmptyState icon="box" title="Nothing here" message="You have no reports or claims from before the guard desk took over." />}
      <Pager page={page} pages={Math.ceil((data?.total ?? 0) / EARLIER_PAGE)} onChange={setPage} />
    </LoadState>
  );
};

const OldActions = () => {
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useLoad(() => getOldActions(page), String(page));
  return (
    <LoadState loading={loading} error={error} onRetry={() => void reload()}>
      <Panel>
        {data?.actions.length ? (
          <ol className="divide-y divide-slate-100 text-sm">
            {data.actions.map((entry) => <li key={entry.id} className="py-3"><strong className="text-slate-950">{actionLabel(entry.action)}</strong> <span className="text-slate-600">by {entry.actor_name || 'someone who has left'}, {formatDateTime(entry.created_at)}</span><p className="break-words text-slate-700">{entry.summary}</p></li>)}
          </ol>
        ) : <p className="text-sm text-slate-600">Nothing was recorded.</p>}
      </Panel>
      <Pager page={page} pages={Math.ceil((data?.total ?? 0) / EARLIER_PAGE)} onChange={setPage} />
    </LoadState>
  );
};

const TABS = [{ id: 'reports', label: 'Reports and claims' }, { id: 'actions', label: 'Guard activity' }] as const;

/** Records from before the college took custody. Nothing here can be changed. */
const Earlier = () => {
  const { user } = useAuth();
  const reviewer = user?.role === 'ADMIN' || user?.role === 'PRINCIPAL';
  const [tab, setTab] = useTab<(typeof TABS)[number]['id']>(reviewer ? ['reports', 'actions'] : ['reports']);
  return (
    <main className="app-page">
      <section className="page-frame max-w-4xl">
        <PageHeader kicker="Archive" title="Earlier reports" subtitle="From before the college kept every found item at the guard desk. These are read-only." />
        {reviewer && <Tabs label="Archive" tabs={TABS} current={tab} onChange={setTab} />}
        {tab === 'reports' ? <><OldReports /><HeldClaims /></> : <OldActions />}
      </section>
    </main>
  );
};

export default Earlier;
