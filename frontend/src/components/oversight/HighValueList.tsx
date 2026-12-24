import { useState } from 'react';
import { getDeskSettings } from '../../api/desk';
import { setHighValueCategories } from '../../api/oversight';
import { useLoad } from '../../hooks/useLoad';
import { ITEM_CATEGORIES, type ItemCategory } from '../../types/item';
import Button from '../common/Button';
import LoadState from '../common/LoadState';
import Panel from '../common/Panel';
import ReasonDialog from '../common/ReasonDialog';

/** Categories where the principal always approves the release. */
const HighValueList = () => {
  const { data, error, loading, reload } = useLoad(getDeskSettings);
  const [edited, setEdited] = useState<ItemCategory[] | null>(null);
  const [saving, setSaving] = useState(false);
  const saved = data?.high_value_categories ?? [];
  const chosen = edited ?? saved;
  const changed = edited !== null && (edited.length !== saved.length || edited.some((category) => !saved.includes(category)));
  return (
    <Panel title="High-value categories" note="New items in these categories always need your approval too. Items already logged keep their setting.">
      <LoadState loading={loading} error={error} onRetry={() => void reload()}>
        <div className="grid gap-1 sm:grid-cols-3">
          {ITEM_CATEGORIES.map((category) => (
            <label key={category} className="flex min-h-11 items-center gap-3 text-sm text-slate-900">
              <input type="checkbox" className="h-5 w-5" checked={chosen.includes(category)} onChange={(event) => setEdited(event.target.checked ? [...chosen, category] : chosen.filter((entry) => entry !== category))} /> {category}
            </label>
          ))}
        </div>
        <Button type="button" className="mt-4" disabled={!changed} onClick={() => setSaving(true)}>Save list</Button>
      </LoadState>
      {saving && <ReasonDialog title="Change the high-value list" note="The change is logged." confirmLabel="Save list" onClose={() => setSaving(false)} onConfirm={async (reason) => { await setHighValueCategories(chosen, reason); await reload(); setEdited(null); }} />}
    </Panel>
  );
};

export default HighValueList;
