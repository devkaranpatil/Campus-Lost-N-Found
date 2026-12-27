import { useState } from 'react';
import { proposeDisposal } from '../../api/review';
import type { DeskItem, Disposal } from '../../types/custody';
import Button from '../common/Button';
import FormInput from '../common/FormInput';
import ReasonDialog from '../common/ReasonDialog';

/** Shown once an item has been held long enough. The principal decides. */
const ProposeDisposal = ({ item, afterDays, onDone }: { item: DeskItem; afterDays: number; onDone: () => void }) => {
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState<Disposal['outcome']>('DONATED');
  const [recipient, setRecipient] = useState('');
  if (item.state !== 'HELD' || Date.now() - Date.parse(item.received_at) < afterDays * 86_400_000) return null;
  return (
    <>
      <Button type="button" variant="secondary" onClick={() => setOpen(true)}>Propose disposal</Button>
      {open && (
        <ReasonDialog title={`Dispose of item ${item.tag}`} note="The principal must approve before the item leaves the desk." confirmLabel="Propose" onClose={() => setOpen(false)}
          onConfirm={async (reason) => { await proposeDisposal(item.id, outcome, recipient, reason); onDone(); }}>
          <div className="form-field">
            <label htmlFor="outcome">What should happen to it?</label>
            <select id="outcome" value={outcome} onChange={(event) => setOutcome(event.target.value as Disposal['outcome'])}><option value="DONATED">Donate it</option><option value="DISPOSED">Dispose of it</option></select>
          </div>
          <FormInput id="recipient" label="Who receives it?" required minLength={3} maxLength={160} value={recipient} onChange={(event) => setRecipient(event.target.value)} placeholder="e.g. a named charity, or e-waste collection" />
        </ReasonDialog>
      )}
    </>
  );
};

export default ProposeDisposal;
