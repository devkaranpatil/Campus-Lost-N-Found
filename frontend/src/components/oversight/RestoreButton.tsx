import { useState } from 'react';
import { restoreItem } from '../../api/oversight';
import type { DeskItem } from '../../types/custody';
import Button from '../common/Button';
import ReasonDialog from '../common/ReasonDialog';

const RestoreButton = ({ item, onDone }: { item: DeskItem; onDone: () => void }) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="secondary" onClick={() => setOpen(true)}>It was found</Button>
      {open && <ReasonDialog title={`Restore item ${item.tag}`} note="The item goes back to being held at the desk." confirmLabel="Restore" onClose={() => setOpen(false)} onConfirm={async (reason) => { await restoreItem(item.id, reason); onDone(); }} />}
    </>
  );
};

export default RestoreButton;
