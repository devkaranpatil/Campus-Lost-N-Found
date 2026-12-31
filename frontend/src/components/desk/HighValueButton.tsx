import { useState } from 'react';
import { setHighValue } from '../../api/desk';
import type { DeskItem } from '../../types/custody';
import Button from '../common/Button';
import ReasonDialog from '../common/ReasonDialog';

/** Any staff member can mark an item high-value; only the principal can undo it. */
const HighValueButton = ({ item, canRemove = false, onDone }: { item: DeskItem; canRemove?: boolean; onDone: () => void }) => {
  const [open, setOpen] = useState(false);
  if (!['HELD', 'MISSING'].includes(item.state) || (item.high_value && !canRemove)) return null;
  const label = item.high_value ? 'Make it an ordinary item' : 'Mark as high value';
  return (
    <>
      <Button type="button" variant="secondary" onClick={() => setOpen(true)}>{label}</Button>
      {open && (
        <ReasonDialog title={item.high_value ? `Make item ${item.tag} an ordinary item` : `Mark item ${item.tag} as high value`} note={item.high_value ? 'An admin alone will then be able to approve its release.' : 'The principal will then have to approve its release too.'}
          confirmLabel={item.high_value ? 'Make ordinary' : 'Mark high value'} onClose={() => setOpen(false)} onConfirm={async (reason) => { await setHighValue(item.id, !item.high_value, reason); onDone(); }} />
      )}
    </>
  );
};

export default HighValueButton;
