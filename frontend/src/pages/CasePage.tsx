import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { principalDecide, revokeApproval } from '../api/oversight';
import { addNote, adminDecide, openCase, reissueCode, ruleOutItem } from '../api/review';
import { sendRequestMessage } from '../api/requests';
import Button from '../components/common/Button';
import LoadState from '../components/common/LoadState';
import RefreshError from '../components/common/RefreshError';
import PageHeader from '../components/common/PageHeader';
import Panel from '../components/common/Panel';
import ReasonDialog from '../components/common/ReasonDialog';
import StateBadge from '../components/common/StateBadge';
import Conversation from '../components/requests/Conversation';
import CaseMatches from '../components/review/CaseMatches';
import LinkItemDialog from '../components/review/LinkItemDialog';
import { formatDate, formatDateTime } from '../custody/format';
import { caseState } from '../custody/states';
import { useLiveUpdates } from '../hooks/useLiveUpdates';
import { useLoad } from '../hooks/useLoad';
import type { CaseMatch, Decision, RequestMessage } from '../types/custody';

const OUTCOMES: Record<Decision['outcome'], string> = {
  APPROVED: 'Approved', REJECTED: 'Recommended or decided to reject', ESCALATED: 'Sent to the principal', SENT_BACK: 'Sent back to the admins', REVOKED: 'Approval revoked',
};

interface Step { title: string; note: string; confirmLabel: string; run: (reason: string) => Promise<unknown> }

/** One case, read by an admin or the principal. Opening it is logged under their name. */
const CasePage = ({ level }: { level: 'ADMIN' | 'PRINCIPAL' }) => {
  const { id = '' } = useParams();
  const { data, error, refreshError, loading, reload } = useLoad(() => openCase(id), id);
  const [picked, setPicked] = useState<string | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [linking, setLinking] = useState(false);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState('');
  const [live, setLive] = useState<RequestMessage[]>([]);

  // Messages are added as they arrive, so reading along doesn't log the case as opened again.
  useLiveUpdates((event) => {
    const message = event?.event === 'message' ? event.data as RequestMessage : null;
    if (message?.request_id === id) setLive((current) => [...current, message]);
  });

  const request = data?.request;
  const admin = level === 'ADMIN';
  const mine = request?.state === (admin ? 'ADMIN_REVIEW' : 'PRINCIPAL_REVIEW');
  const usable = data?.matches.filter((match) => match.state !== 'RULED_OUT' && match.item.state === 'HELD') ?? [];
  // The principal decides about the item the admin reviewed; otherwise a lone match is the obvious choice.
  const fixedItem = admin ? null : request?.item_id ?? null;
  const itemId = fixedItem ?? (usable.some((match) => match.item.id === picked) ? picked : usable.length === 1 ? usable[0].item.id : null);
  const itemTag = data?.matches.find((match) => match.item.id === itemId)?.item.tag;
  const known = new Set(data?.messages.map((message) => message.id));
  const messages = [...(data?.messages ?? []), ...live.filter((message, index) => message.request_id === id && !known.has(message.id) && live.findIndex((other) => other.id === message.id) === index)];

  const steps: Record<string, Step> = {
    approve: admin
      ? { title: `Approve item ${itemTag}`, note: 'If the item is high-value, disputed or was escalated, the principal decides next. Otherwise the student gets a pickup code.', confirmLabel: 'Approve', run: (reason) => adminDecide(id, 'APPROVE', itemId, reason) }
      : { title: `Approve item ${itemTag}`, note: 'The student gets a pickup code at once.', confirmLabel: 'Approve', run: (reason) => principalDecide(id, 'APPROVE', itemId, reason) },
    reject: { title: 'Reject this request', note: 'The student sees this reason. Do not mention what is at the desk.', confirmLabel: 'Reject', run: (reason) => (admin ? adminDecide(id, 'REJECT', null, reason) : principalDecide(id, 'REJECT', null, reason)) },
    escalate: { title: 'Send to the principal', note: 'Only staff see this reason.', confirmLabel: 'Send to principal', run: (reason) => adminDecide(id, 'ESCALATE', itemId, reason) },
    sendBack: { title: 'Send back to the admins', note: 'Say what they should check. Only staff see this.', confirmLabel: 'Send back', run: (reason) => principalDecide(id, 'SEND_BACK', null, reason) },
    revoke: { title: 'Revoke the approval', note: 'The pickup code stops working and the case comes back to you.', confirmLabel: 'Revoke', run: (reason) => revokeApproval(id, reason) },
    reissue: { title: 'Issue a new pickup code', note: 'The old code stops working. You will not see the new one; it goes to the student only.', confirmLabel: 'Issue new code', run: (reason) => reissueCode(id, reason) },
  };
  const ruleOut = (match: CaseMatch) => setStep({
    title: `Rule out item ${match.item.tag}`, note: 'It stays on record but can no longer be approved for this request.', confirmLabel: 'Rule out', run: (reason) => ruleOutItem(id, match.item.id, reason),
  });
  const saveNote = async () => {
    if (!note.trim()) return;
    setNoteError('');
    try { await addNote(id, note.trim()); setNote(''); await reload(); } catch (err) { setNoteError((err as Error).message); }
  };

  return (
    <main className="app-page">
      <section className="page-frame">
        <Link to={admin ? '/admin' : '/principal'} className="text-link mb-5">Back to {admin ? 'the review queue' : 'the overview'}</Link>
        <RefreshError message={refreshError} onRetry={() => void reload()} />
        <LoadState loading={loading} error={error} onRetry={() => void reload()}>
          {data && request && (
            <>
              <PageHeader kicker={request.category} title={request.title} subtitle={`Lost ${formatDate(request.lost_on)} · ${request.location} · asked ${formatDateTime(request.created_at)}`} actions={<StateBadge {...caseState(request.state)} />} />
              {request.principal_because && <p className="mb-5 rounded-lg bg-amber-50 p-4 text-sm text-amber-900">Why the principal decides: {request.principal_because}</p>}
              {data.code_locked && <p className="app-error mb-5" role="alert">The pickup code is locked after too many wrong tries. {admin ? 'Speak to the student, then issue a new code.' : 'An admin can issue a new code.'}</p>}
              <div className="grid items-start gap-5 lg:grid-cols-2">
                <div className="space-y-5">
                  <Panel title="The student">
                    <dl className="grid grid-cols-2 gap-3 text-sm">
                      <div><dt className="text-slate-500">Name</dt><dd className="font-semibold text-slate-950">{request.student_name}</dd></div>
                      <div><dt className="text-slate-500">Roll number</dt><dd className="font-semibold text-slate-950">{request.roll_number}</dd></div>
                      <div><dt className="text-slate-500">Contact</dt><dd className="font-semibold text-slate-950">{request.contact_number}</dd></div>
                      <div><dt className="text-slate-500">Requests so far</dt><dd className="font-semibold text-slate-950">{data.student.requests}, {data.student.rejected} rejected</dd></div>
                    </dl>
                    <p className="mt-4 whitespace-pre-wrap break-words text-sm text-slate-800">{request.description}</p>
                  </Panel>
                  <Panel title="Verification chat" note="Ask for something the item itself does not show, such as a bill or serial number. Never reveal what the desk recorded.">
                    <Conversation messages={messages} viewer="STAFF" closedNote={mine ? '' : 'You can write here while the case is with you.'}
                      onSend={mine ? async (body) => { await sendRequestMessage(id, body); await reload(); } : undefined} />
                  </Panel>
                </div>
                <div className="space-y-5">
                  <Panel title="Possible items">
                    <CaseMatches data={data} selected={mine ? itemId : request.item_id} onSelect={mine && !fixedItem ? setPicked : undefined} onRuleOut={mine && admin ? ruleOut : undefined} />
                    {admin && ['ADMIN_REVIEW', 'NOT_AT_DESK'].includes(request.state) && <Button type="button" variant="secondary" className="mt-4" onClick={() => setLinking(true)}>Link another item</Button>}
                  </Panel>
                  {(mine || request.state === 'APPROVED') && (
                    <Panel title="Decision" note={mine && !itemId ? 'Choose the matching item before approving.' : undefined}>
                      <div className="flex flex-wrap gap-2">
                        {mine && <Button type="button" disabled={!itemId} onClick={() => setStep(steps.approve)}>Approve</Button>}
                        {mine && <Button type="button" variant="secondary" onClick={() => setStep(steps.reject)}>Reject</Button>}
                        {mine && admin && <Button type="button" variant="secondary" onClick={() => setStep(steps.escalate)}>Send to principal</Button>}
                        {mine && !admin && <Button type="button" variant="secondary" onClick={() => setStep(steps.sendBack)}>Send back</Button>}
                        {request.state === 'APPROVED' && admin && <Button type="button" variant="secondary" onClick={() => setStep(steps.reissue)}>Issue a new code</Button>}
                        {request.state === 'APPROVED' && !admin && <Button type="button" variant="secondary" onClick={() => setStep(steps.revoke)}>Revoke approval</Button>}
                      </div>
                      {request.state === 'APPROVED' && request.collect_by && <p className="mt-3 text-sm text-slate-600">Waiting for collection until {formatDate(request.collect_by)}.</p>}
                    </Panel>
                  )}
                  <Panel title="Decisions so far">
                    {data.decisions.length === 0 ? <p className="text-sm text-slate-600">None yet.</p> : (
                      <ol className="space-y-3 text-sm">
                        {data.decisions.map((decision) => (
                          <li key={decision.id}>
                            <strong className="text-slate-950">{OUTCOMES[decision.outcome]}</strong>
                            <span className="text-slate-600"> by {decision.decider_name} ({decision.level === 'ADMIN' ? 'admin' : 'principal'}), {formatDateTime(decision.created_at)}</span>
                            <p className="mt-0.5 break-words text-slate-700">{decision.reason}</p>
                          </li>
                        ))}
                      </ol>
                    )}
                  </Panel>
                  <Panel title="Staff notes" note="Only admins and the principal can read these.">
                    <ul className="space-y-2 text-sm">
                      {data.notes.map((entry) => <li key={entry.id} className="break-words text-slate-800">{entry.body} <span className="text-slate-500">({entry.author_name}, {formatDateTime(entry.created_at)})</span></li>)}
                    </ul>
                    <form className="mt-3 flex items-end gap-2" onSubmit={(event) => { event.preventDefault(); void saveNote(); }}>
                      <input aria-label="New staff note" className="form-control min-w-0 flex-1" maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} />
                      <Button type="submit" variant="secondary" disabled={!note.trim()}>Add note</Button>
                    </form>
                    {noteError && <p className="mt-2 text-sm text-red-600" role="alert">{noteError}</p>}
                  </Panel>
                </div>
              </div>
            </>
          )}
        </LoadState>
        {step && <ReasonDialog title={step.title} note={step.note} confirmLabel={step.confirmLabel} onClose={() => setStep(null)} onConfirm={async (reason) => { await step.run(reason); await reload(); }} />}
        {linking && <LinkItemDialog requestId={id} onClose={() => setLinking(false)} onLinked={() => void reload()} />}
      </section>
    </main>
  );
};

export default CasePage;
