import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { sendAssistantMessage, type AssistantDraft } from '../../api/assistant';
import type { Item } from '../../types/item';
import { getItemImages } from '../../types/item';
import { getErrorMessage } from '../../utils/getErrorMessage';
import Button from '../common/Button';
import Icon from '../common/Icon';

type NewChatEntry =
  | { from: 'student'; text: string }
  | { from: 'bot'; text: string; matches?: Item[] };
type ChatEntry = NewChatEntry & { id: number };

const GREETING =
  "Tell me what you lost or found, in your own words - for example: \"Lost my black boAt earbuds near the canteen yesterday\". I'll look for matching reports and can fill in a report for you.";

/**
 * Floating helper: a student types a description, it picks out the item,
 * place and date (rule-based, no AI), shows reports that could match and
 * pre-fills a new report with the details.
 */
const AssistantChat = () => {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<ChatEntry[]>([{ id: 0, from: 'bot', text: GREETING }]);
  const [draft, setDraft] = useState<AssistantDraft>({});
  const [missing, setMissing] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const nextId = useRef(1);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' });
  }, [entries]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const add = (entry: NewChatEntry) => {
    const id = nextId.current;
    nextId.current += 1;
    setEntries((current) => [...current, { ...entry, id }]);
  };

  const send = async (message: string) => {
    const trimmed = message.trim();
    if (!trimmed || sending) return;
    add({ from: 'student', text: trimmed });
    setText('');
    setSending(true);
    try {
      const result = await sendAssistantMessage(trimmed, draft);
      setDraft(result.draft);
      setMissing(result.missing);
      add({ from: 'bot', text: result.reply, matches: result.matches });
    } catch (err) {
      add({ from: 'bot', text: getErrorMessage(err, "Sorry, I couldn't read that. Try again in a moment.") });
    } finally {
      setSending(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send(text);
  };

  const startOver = () => {
    setDraft({});
    setMissing([]);
    setEntries([{ id: 0, from: 'bot', text: GREETING }]);
  };

  const createReport = () => {
    if (!draft.type) return;
    setOpen(false);
    navigate(`/report/${draft.type.toLowerCase()}`, { state: { prefill: draft } });
  };

  const canCreate = Boolean(draft.type && draft.category);

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-24 right-4 z-[1000] flex items-center gap-2 rounded-full bg-slate-900 p-3.5 text-sm sm:px-4 sm:py-3 font-semibold text-white shadow-lg transition hover:bg-slate-800 md:bottom-6 md:right-6"
          aria-label="Open the lost and found helper"
        >
          <Icon name="search" size={18} /> <span className="hidden sm:inline">Describe an item</span>
        </button>
      )}
      {open && (
        <section
          role="dialog"
          aria-label="Lost and found helper"
          className="fixed inset-x-3 bottom-24 z-[1000] flex max-h-[70vh] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl md:inset-x-auto md:bottom-6 md:right-6 md:w-[400px]"
        >
          <header className="flex items-center justify-between gap-2 bg-slate-900 px-4 py-3 text-white">
            <div>
              <h2 className="text-sm font-semibold">Lost &amp; found helper</h2>
              <p className="text-xs text-slate-300">Describe it; I'll search and fill in a report.</p>
            </div>
            <div className="flex items-center gap-3">
              <button type="button" onClick={startOver} className="text-xs text-slate-300 underline-offset-2 hover:text-white hover:underline">Start over</button>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close helper" className="rounded p-1 hover:bg-white/10"><Icon name="close" size={16} /></button>
            </div>
          </header>

          <div className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
            {entries.map((entry) => (
              <div key={entry.id} className={`flex ${entry.from === 'student' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[88%] rounded-lg px-3 py-2 text-sm ${entry.from === 'student' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-800'}`}>
                  <p className="whitespace-pre-wrap">{entry.text}</p>
                  {entry.from === 'bot' && entry.matches && entry.matches.length > 0 && (
                    <ul className="mt-2 space-y-2">
                      {entry.matches.map((item) => {
                        const photo = getItemImages(item)[0];
                        return (
                          <li key={item._id}>
                            <Link to={`/items/${item._id}`} onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-md bg-white p-2 ring-1 ring-slate-200 hover:ring-slate-400">
                              {photo ? <img src={photo.url} alt="" className="h-10 w-10 rounded object-cover" /> : <span className="flex h-10 w-10 items-center justify-center rounded bg-slate-100 text-slate-400"><Icon name="box" size={18} /></span>}
                              <span className="min-w-0">
                                <span className="block truncate font-medium text-slate-900">{item.title}</span>
                                <span className="block text-xs text-slate-500">{item.type === 'FOUND' ? 'Found' : 'Lost'} · {item.location}</span>
                              </span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            ))}
            {sending && <p className="text-xs text-slate-400">Reading…</p>}
            <div ref={endRef} />
          </div>

          <div className="border-t border-slate-200 p-3">
            {missing.includes('type') && entries.length > 1 && (
              <div className="mb-2 flex gap-2">
                <Button type="button" variant="secondary" onClick={() => void send('I lost it')}>I lost it</Button>
                <Button type="button" variant="secondary" onClick={() => void send('I found it')}>I found it</Button>
              </div>
            )}
            {canCreate && (
              <Button type="button" className="mb-2 w-full" onClick={createReport}>
                Create {draft.type === 'LOST' ? 'lost' : 'found'} report with these details
              </Button>
            )}
            <form onSubmit={submit} className="flex gap-2">
              <input
                ref={inputRef}
                value={text}
                onChange={(event) => setText(event.target.value)}
                maxLength={500}
                placeholder="e.g. lost a blue water bottle in the library today"
                aria-label="Describe the item"
                className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <Button type="submit" loading={sending} disabled={!text.trim()}>Send</Button>
            </form>
          </div>
        </section>
      )}
    </>
  );
};

export default AssistantChat;
