import { useEffect, useState } from 'react';
import { getDeskItems } from '../../api/desk';
import { linkItem } from '../../api/review';
import { useLoad } from '../../hooks/useLoad';
import ReasonDialog from '../common/ReasonDialog';

/** Links an item the automatic match missed. */
const LinkItemDialog = ({ requestId, onClose, onLinked }: { requestId: string; onClose: () => void; onLinked: () => void }) => {
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [itemId, setItemId] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(typed), 300);
    return () => window.clearTimeout(timer);
  }, [typed]);
  const { data, error } = useLoad(() => getDeskItems({ states: ['HELD'], search }), search);
  return (
    <ReasonDialog title="Link an item" note="The student is not told which item it is. They will be asked the verification questions if they have not answered yet." confirmLabel="Link item"
      onClose={onClose} onConfirm={async (reason) => { await linkItem(requestId, itemId, reason); onLinked(); }}>
      <div className="form-field"><label htmlFor="link-search">Find an item by tag or title</label><input id="link-search" type="search" value={typed} onChange={(event) => { setTyped(event.target.value); setItemId(''); }} /></div>
      <div className="form-field">
        <label htmlFor="link-item">Item</label>
        <select id="link-item" required value={itemId} onChange={(event) => setItemId(event.target.value)}>
          <option value="">{data ? (data.items.length ? 'Choose an item' : 'No items found') : 'Loading…'}</option>
          {data?.items.map((item) => <option key={item.id} value={item.id}>{item.tag} · {item.title}</option>)}
        </select>
        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      </div>
    </ReasonDialog>
  );
};

export default LinkItemDialog;
