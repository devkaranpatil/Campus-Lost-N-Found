import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { appealRequest, getMyRequest, getRequestMessages, sendRequestMessage, withdrawRequest } from '../api/requests';
import Button from '../components/common/Button';
import EmptyState from '../components/common/EmptyState';
import LoadState from '../components/common/LoadState';
import RefreshError from '../components/common/RefreshError';
import PageHeader from '../components/common/PageHeader';
import Panel from '../components/common/Panel';
import PrivatePhotos from '../components/common/PrivatePhotos';
import ReasonDialog from '../components/common/ReasonDialog';
import StateBadge from '../components/common/StateBadge';
import Conversation from '../components/requests/Conversation';
import PickupCode from '../components/requests/PickupCode';
import { formatDate, formatDateTime } from '../custody/format';
import { requestState } from '../custody/states';
import { useLiveUpdates } from '../hooks/useLiveUpdates';
import { useLoad } from '../hooks/useLoad';

/** One request: where it stands, the chat, and the pickup code once approved. */
const RequestDetails = () => {
  const { id = '' } = useParams();
  const [dialog, setDialog] = useState<'withdraw' | 'appeal' | null>(null);
  const { data, error, refreshError, loading, reload } = useLoad(async () => {
    const [request, messages] = await Promise.all([getMyRequest(id), getRequestMessages(id)]);
    return { request, messages };
  }, id);
  useLiveUpdates(() => void reload());

  const request = data?.request;
  if (data && !request) {
    return (
      <main className="app-page"><section className="page-frame">
        <EmptyState title="Request not found" message="It may belong to another account." action={<Link to="/requests"><Button>My requests</Button></Link>} />
      </section></main>
    );
  }
  const shown = request && requestState(request.state);
  const chatOpen = request?.state === 'QUESTIONS' || request?.state === 'BEING_CHECKED';
  const canWithdraw = chatOpen || request?.state === 'NOT_AT_DESK' || request?.state === 'APPROVED';

  return (
    <main className="app-page">
      <section className="page-frame max-w-4xl">
        <Link to="/requests" className="text-link mb-5">Back to my requests</Link>
        <RefreshError message={refreshError} onRetry={() => void reload()} />
        <LoadState loading={loading} error={error} onRetry={() => void reload()}>
          {request && shown && (
            <>
              <PageHeader kicker={request.category} title={request.title} subtitle={`Lost ${formatDate(request.lost_on)} · ${request.location}`} actions={<StateBadge {...shown} />} />
              <div className="space-y-5">
                <Panel>
                  <p className="text-slate-900" role="status">{shown.message}</p>
                  {request.reason && <p className="mt-3 text-sm text-slate-700"><strong>Reason:</strong> {request.reason}</p>}
                  {request.collect_by && request.state === 'APPROVED' && <p className="mt-3 text-sm text-slate-700">Collect it by <strong>{formatDate(request.collect_by)}</strong>.</p>}
                  {request.state === 'COLLECTED' && request.item?.returned_at && <p className="mt-3 text-sm text-slate-700">Handed over {formatDateTime(request.item.returned_at)}.</p>}
                  {request.code && request.item && <div className="mt-4"><PickupCode code={request.code} tag={request.item.tag} locked={request.code_locked} /></div>}
                  <div className="mt-4 flex flex-wrap gap-2 empty:hidden">
                    {request.can_appeal && <Button type="button" onClick={() => setDialog('appeal')}>Appeal to the principal</Button>}
                    {canWithdraw && <Button type="button" variant="secondary" onClick={() => setDialog('withdraw')}>Withdraw request</Button>}
                    {!canWithdraw && request.state !== 'COLLECTED' && <Link to="/ask"><Button type="button" variant="secondary">Send a new request</Button></Link>}
                  </div>
                </Panel>
                {request.item && <Panel title="Your item"><PrivatePhotos photos={request.item.photos} alt={request.item.title} /></Panel>}
                {data.messages.length > 0 && (
                  <Panel title="Messages">
                    <Conversation
                      messages={data.messages}
                      viewer="STUDENT"
                      closedNote="This chat is closed."
                      onSend={chatOpen ? async (body) => { await sendRequestMessage(id, body); await reload(); } : undefined}
                    />
                  </Panel>
                )}
                <Panel title="What you told us"><p className="whitespace-pre-wrap break-words text-sm text-slate-700">{request.description}</p></Panel>
              </div>
            </>
          )}
        </LoadState>
        {dialog === 'withdraw' && (
          <ReasonDialog title="Withdraw this request?" note={request?.state === 'APPROVED' ? 'Your pickup code will stop working and the item will be available to others.' : 'The college will stop looking into it. You can send a new request later.'}
            confirmLabel="Withdraw" withoutReason onClose={() => setDialog(null)} onConfirm={async () => { await withdrawRequest(id); await reload(); }} />
        )}
        {dialog === 'appeal' && (
          <ReasonDialog title="Appeal to the principal" note="You can appeal once. Say what was missed; the principal will read it." confirmLabel="Send appeal"
            onClose={() => setDialog(null)} onConfirm={async (reason) => { await appealRequest(id, reason); await reload(); }} />
        )}
      </section>
    </main>
  );
};

export default RequestDetails;
