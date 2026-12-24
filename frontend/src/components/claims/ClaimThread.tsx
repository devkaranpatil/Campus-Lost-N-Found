import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { getClaimMessagesRequest, sendClaimMessageRequest } from '../../api/claims';
import { useNotifications } from '../../hooks/useNotifications';
import type { ClaimMessage } from '../../types/claim';
import { getErrorMessage } from '../../utils/getErrorMessage';
import Button from '../common/Button';

interface ClaimThreadProps {
  claimId: string;
  currentUserId?: string;
  /** False for guards (read-only) and closed claims. */
  canPost: boolean;
}

const formatTime = (value: string) =>
  new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(value));

const senderOf = (message: ClaimMessage) =>
  typeof message.sender === 'string' ? { _id: message.sender, name: 'Someone', role: 'STUDENT' } : message.sender;

/**
 * Private conversation between a claimant and the reporter, so neither has
 * to share a phone number. New messages arrive live over the alert stream.
 */
const ClaimThread = ({ claimId, currentUserId, canPost }: ClaimThreadProps) => {
  const { subscribe } = useNotifications();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ClaimMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setMessages(await getClaimMessagesRequest(claimId));
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load messages'));
    } finally {
      setLoading(false);
    }
  }, [claimId]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  useEffect(() => {
    if (!open) return undefined;
    return subscribe((event) => {
      const data = event.data as { claimId?: string; message?: ClaimMessage };
      if (event.event !== 'message' || data.claimId !== claimId || !data.message) return;
      const incoming = data.message;
      setMessages((current) => (current.some((entry) => entry._id === incoming._id) ? current : [...current, incoming]));
    });
  }, [open, claimId, subscribe]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' });
  }, [messages]);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft.trim()) return;
    setSending(true);
    setError('');
    try {
      const message = await sendClaimMessageRequest(claimId, draft);
      setMessages((current) => [...current, message]);
      setDraft('');
    } catch (err) {
      setError(getErrorMessage(err, 'Could not send message'));
    } finally {
      setSending(false);
    }
  };

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-4 text-sm font-semibold text-slate-700 underline-offset-2 hover:underline">
        Open conversation
      </button>
    );
  }

  return (
    <section className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3" aria-label="Conversation">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-900">Conversation</h3>
        <button type="button" onClick={() => setOpen(false)} className="text-xs font-medium text-slate-500 hover:text-slate-900">Hide</button>
      </div>
      <div className="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1">
        {loading && messages.length === 0 && <p className="text-sm text-slate-500">Loading…</p>}
        {!loading && messages.length === 0 && <p className="text-sm text-slate-500">No messages yet. Agree on a time and place, or ask a detail only the owner would know.</p>}
        {messages.map((message) => {
          const sender = senderOf(message);
          const mine = sender._id === currentUserId;
          return (
            <div key={message._id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${mine ? 'bg-slate-900 text-white' : 'bg-white text-slate-800 ring-1 ring-slate-200'}`}>
                <p className="whitespace-pre-wrap break-words">{message.body}</p>
                <p className={`mt-1 text-[11px] ${mine ? 'text-slate-300' : 'text-slate-400'}`}>
                  {mine ? 'You' : sender.name}{sender.role === 'GUARD' ? ' (guard)' : ''} · {formatTime(message.createdAt)}
                </p>
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      {canPost ? (
        <form onSubmit={(event) => void send(event)} className="mt-3 flex gap-2">
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={1000}
            placeholder="Write a message"
            aria-label="Message"
            className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          />
          <Button type="submit" loading={sending} disabled={!draft.trim()}>Send</Button>
        </form>
      ) : (
        <p className="mt-3 text-xs text-slate-500">This conversation is read-only.</p>
      )}
    </section>
  );
};

export default ClaimThread;
