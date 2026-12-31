import { useEffect, useRef, useState, type FormEvent } from 'react';
import { formatDateTime } from '../../custody/format';
import type { RequestMessage } from '../../types/custody';
import { getErrorMessage } from '../../utils/getErrorMessage';
import Button from '../common/Button';

const SENDERS: Record<RequestMessage['sender_kind'], string> = { ASSISTANT: 'Assistant', STUDENT: 'Student', ADMIN: 'College admin', PRINCIPAL: 'Principal' };

interface ConversationProps {
  messages: RequestMessage[];
  /** Which side of the chat this reader is on. */
  viewer: 'STUDENT' | 'STAFF';
  /** Leave out when this person can't write now. */
  onSend?: (body: string) => Promise<void>;
  closedNote: string;
}

/** The verification chat: scripted questions first, then the college in the same thread. */
const Conversation = ({ messages, viewer, onSend, closedNote }: ConversationProps) => {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const listRef = useRef<HTMLOListElement>(null);
  const last = messages.at(-1)?.id;

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [last]);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (!onSend || !text.trim() || sending) return;
    setSending(true);
    setError('');
    try {
      await onSend(text.trim());
      setText('');
    } catch (err) {
      setError(getErrorMessage(err, 'Your message was not sent'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div>
      <ol ref={listRef} className="max-h-[26rem] space-y-3 overflow-y-auto pr-1" aria-label="Messages" aria-live="polite">
        {messages.length === 0 && <li className="text-sm text-slate-500">No messages.</li>}
        {messages.map((message) => {
          const mine = (message.sender_kind === 'STUDENT') === (viewer === 'STUDENT') && message.sender_kind !== 'ASSISTANT';
          const who = message.sender_kind === 'ASSISTANT' ? 'Assistant'
            : viewer === 'STUDENT' && mine ? 'You' : `${message.sender_name} (${SENDERS[message.sender_kind]})`;
          return (
            <li key={message.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${mine ? 'bg-slate-900 text-white' : viewer === 'STAFF' && message.sender_kind === 'STUDENT' ? 'bg-blue-50 text-slate-900' : 'bg-slate-100 text-slate-800'}`}>
                <p className="whitespace-pre-wrap break-words">{message.body}</p>
                <p className="mt-1 text-xs opacity-80">{who} · {formatDateTime(message.created_at)}</p>
              </div>
            </li>
          );
        })}
      </ol>
      {error && <p className="app-error mt-3" role="alert">{error}</p>}
      {onSend ? (
        <form onSubmit={(event) => void send(event)} className="mt-4 flex items-end gap-2">
          <textarea aria-label="Your message" className="form-control min-w-0 flex-1" rows={2} maxLength={1000} required value={text} onChange={(event) => setText(event.target.value)} placeholder="Write your answer" />
          <Button type="submit" loading={sending} disabled={!text.trim()}>Send</Button>
        </form>
      ) : <p className="mt-4 text-sm text-slate-500">{closedNote}</p>}
    </div>
  );
};

export default Conversation;
