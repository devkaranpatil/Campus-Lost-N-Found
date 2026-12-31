import { useState, type FormEvent } from 'react';
import { sendAssistantMessage, type AssistantDraft } from '../../api/assistant';
import { getErrorMessage } from '../../utils/getErrorMessage';
import Button from '../common/Button';
import Icon from '../common/Icon';

/** Turns a plain description into the form below it. Rule-based; it never looks at the desk. */
const DescribeBox = ({ onDraft }: { onDraft: (draft: AssistantDraft) => void }) => {
  const [text, setText] = useState('');
  const [draft, setDraft] = useState<AssistantDraft>({});
  const [reply, setReply] = useState('');
  const [reading, setReading] = useState(false);

  const read = async (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim() || reading) return;
    setReading(true);
    try {
      const result = await sendAssistantMessage(text.trim(), draft);
      setDraft(result.draft);
      onDraft(result.draft);
      setReply(result.reply);
      setText(''); // The reply may ask for what is missing, so the next message adds to this one.
    } catch (err) {
      setReply(getErrorMessage(err, "Sorry, I couldn't read that. You can fill in the form yourself."));
    } finally {
      setReading(false);
    }
  };

  const startOver = () => { setDraft({}); setReply(''); setText(''); };

  return (
    <form className="panel mb-5" onSubmit={(event) => void read(event)}>
      <h2 className="flex items-center gap-2"><Icon name="sparkle" size={19} /> Describe it in your own words</h2>
      <p className="mb-3 mt-1 text-sm text-slate-600">Optional. One sentence is enough, and the form below fills itself in.</p>
      <div className="flex flex-wrap gap-2">
        <input className="form-control min-w-0 flex-1 basis-64" aria-label="Describe the item" readOnly={reading} maxLength={500} value={text} onChange={(event) => setText(event.target.value)} placeholder="Lost my black boAt earbuds near the canteen yesterday" />
        <Button type="submit" variant="secondary" loading={reading} disabled={!text.trim()}>Fill in the form</Button>
      </div>
      {reply && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4">
          <p role="status" className="min-w-0 flex-1 basis-64 whitespace-pre-wrap text-sm text-slate-800">{reply}</p>
          <Button type="button" variant="quiet" disabled={reading} onClick={startOver}>Start over</Button>
        </div>
      )}
    </form>
  );
};

export default DescribeBox;
