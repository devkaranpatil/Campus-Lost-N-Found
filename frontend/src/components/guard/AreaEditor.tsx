import { useState, type FormEvent } from 'react';
import { addAreaRequest, renameAreaRequest, setAreaActiveRequest } from '../../api/campus';
import { useCampusStructure } from '../../hooks/useCampusStructure';
import { getErrorMessage } from '../../utils/getErrorMessage';
import Button from '../common/Button';

interface AreaEditorProps {
  /** Called after any change, so other views of the campus can refresh. */
  onChanged?: () => void;
}

const SELECT_CLASS = 'rounded-lg border border-slate-300 px-3 py-1.5 text-sm';

/**
 * Guards name the rooms and spots on each floor that reporters can pick.
 * Areas are never deleted: retiring one hides it from new reports while old
 * reports keep it.
 */
const AreaEditor = ({ onChanged }: AreaEditorProps) => {
  const { buildings, loading, error: loadError, reload } = useCampusStructure();
  const [buildingCode, setBuildingCode] = useState('');
  const [level, setLevel] = useState<number | null>(null);
  const [newName, setNewName] = useState('');
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const withFloors = buildings.filter((candidate) => candidate.floors.length > 0);
  // Until the guard chooses, show the first building and its lowest floor.
  const building = withFloors.find((candidate) => candidate.code === buildingCode) ?? withFloors[0];
  const floor = building?.floors.find((candidate) => candidate.level === level) ?? building?.floors[0];

  /** Runs one change, then reloads the campus. Returns whether it worked. */
  const save = async (change: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await change();
      await reload();
      onChanged?.();
      return true;
    } catch (err) {
      setError(getErrorMessage(err, 'Could not save the area'));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (!building || !floor || newName.trim().length < 2) return;
    if (await save(() => addAreaRequest(building.code, floor.level, newName))) setNewName('');
  };

  const rename = async (event: FormEvent) => {
    event.preventDefault();
    if (!editing || editing.name.trim().length < 2) return;
    if (await save(() => renameAreaRequest(editing.id, editing.name))) setEditing(null);
  };

  if (loadError) return <p className="app-error mt-4" role="alert">{loadError}</p>;
  if (loading && buildings.length === 0) return <div className="mt-4 h-24 animate-pulse rounded-lg bg-slate-100" aria-label="Loading areas" />;
  if (!building || !floor) return null;

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="area-building" className="block text-xs font-medium text-slate-500">Building</label>
          <select
            id="area-building"
            className={SELECT_CLASS}
            value={building.code}
            onChange={(event) => {
              setBuildingCode(event.target.value);
              setLevel(null);
              setEditing(null);
            }}
          >
            {withFloors.map((candidate) => <option key={candidate.code} value={candidate.code}>{candidate.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="area-floor" className="block text-xs font-medium text-slate-500">Floor</label>
          <select
            id="area-floor"
            className={SELECT_CLASS}
            value={floor.level}
            onChange={(event) => {
              setLevel(Number(event.target.value));
              setEditing(null);
            }}
          >
            {building.floors.map((candidate) => <option key={candidate.level} value={candidate.level}>{candidate.label}</option>)}
          </select>
        </div>
      </div>

      {error && <p className="app-error mt-3" role="alert">{error}</p>}

      <ul className="mt-4 divide-y divide-slate-100">
        {floor.areas.length === 0 && <li className="py-2 text-sm text-slate-500">No areas on this floor yet.</li>}
        {floor.areas.map((area) =>
          editing?.id === area.id ? (
            <li key={area.id} className="py-2">
              <form onSubmit={rename} className="flex flex-wrap items-center gap-2">
                <input
                  aria-label={`New name for ${area.name}`}
                  className={SELECT_CLASS}
                  value={editing.name}
                  minLength={2}
                  maxLength={60}
                  required
                  onChange={(event) => setEditing({ id: area.id, name: event.target.value })}
                />
                <Button type="submit" loading={busy}>Save name</Button>
                <Button type="button" variant="quiet" onClick={() => setEditing(null)}>Cancel</Button>
              </form>
            </li>
          ) : (
            <li key={area.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
              <span className={area.active ? 'text-slate-900' : 'text-slate-500 line-through'}>{area.name}</span>
              {!area.active && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">Retired</span>}
              <span className="ml-auto flex gap-2">
                <Button type="button" variant="quiet" disabled={busy} aria-label={`Rename ${area.name}`} onClick={() => setEditing({ id: area.id, name: area.name })}>
                  Rename
                </Button>
                <Button
                  type="button"
                  variant="quiet"
                  disabled={busy}
                  aria-label={`${area.active ? 'Retire' : 'Restore'} ${area.name}`}
                  onClick={() => void save(() => setAreaActiveRequest(area.id, !area.active))}
                >
                  {area.active ? 'Retire' : 'Restore'}
                </Button>
              </span>
            </li>
          )
        )}
      </ul>

      <form onSubmit={add} className="mt-4 flex flex-wrap items-end gap-2">
        <div>
          <label htmlFor="new-area-name" className="block text-xs font-medium text-slate-500">
            Add an area to {building.name}, {floor.label.toLowerCase()}
          </label>
          <input
            id="new-area-name"
            className={SELECT_CLASS}
            value={newName}
            minLength={2}
            maxLength={60}
            required
            placeholder="e.g. Lab 204"
            onChange={(event) => setNewName(event.target.value)}
          />
        </div>
        <Button type="submit" loading={busy}>Add area</Button>
      </form>
    </div>
  );
};

export default AreaEditor;
