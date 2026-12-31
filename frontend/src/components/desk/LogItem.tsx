import { useRef, useState, type FormEvent } from 'react';
import { getDeskSettings, logDeskItem } from '../../api/desk';
import { useCampusStructure } from '../../hooks/useCampusStructure';
import { useLoad } from '../../hooks/useLoad';
import { EMPTY_PLACE, type PlaceValue } from '../../types/campus';
import type { LoggedItem } from '../../types/custody';
import { ITEM_CATEGORIES, type ItemCategory } from '../../types/item';
import { getErrorMessage } from '../../utils/getErrorMessage';
import LocationPicker from '../campus/LocationPicker';
import Button from '../common/Button';
import FormInput from '../common/FormInput';
import ItemNameInput from '../common/ItemNameInput';
import Panel from '../common/Panel';
import PhotoPicker from './PhotoPicker';

const EMPTY = { title: '', category: '' as ItemCategory | '', description: '', marks: '', finder_name: '', finder_contact: '', finder_email: '' };

/** A guard records an item that was handed in, then gives the finder a receipt. */
const LogItem = () => {
  const { buildings, loading: placesLoading, error: placesError, reload } = useCampusStructure({ fresh: true });
  const { data: settings } = useLoad(getDeskSettings);
  const [form, setForm] = useState(EMPTY);
  const [place, setPlace] = useState<PlaceValue>(EMPTY_PLACE);
  const [photos, setPhotos] = useState<File[]>([]);
  const [valuable, setValuable] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [logged, setLogged] = useState<LoggedItem | null>(null);
  const locked = useRef(false);
  const set = (field: keyof typeof form) => (event: { target: { value: string } }) => setForm((current) => ({ ...current, [field]: event.target.value }));
  const alwaysValuable = Boolean(form.category && settings?.high_value_categories.includes(form.category));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (locked.current) return;
    if (photos.length === 0) { setError('Add at least one photo of the item'); return; }
    locked.current = true;
    setSaving(true);
    setError('');
    try {
      setLogged(await logDeskItem({
        ...form, category: form.category as ItemCategory, building_code: place.buildingCode, floor_level: place.floorLevel, area_id: place.areaId, valuable, photos,
      }));
      window.scrollTo({ top: 0 });
    } catch (err) {
      setError(getErrorMessage(err, 'The item was not logged. Please try again.'));
    } finally {
      locked.current = false;
      setSaving(false);
    }
  };

  if (logged) {
    return (
      <Panel title="Item logged" className="max-w-2xl">
        <div role="status">
          <p className="text-sm text-slate-600">1. Write this tag on a label and attach it to the item.</p>
          <p className="item-label mt-2"><span>Item tag</span><strong data-testid="item-tag">{logged.tag}</strong></p>
          <p className="mt-6 text-sm text-slate-600">2. Give the finder this receipt code. They can check it at any time on the receipt page.</p>
          <p className="item-label item-label--code mt-2"><span>Finder's receipt</span><strong data-testid="receipt-code">{logged.receipt}</strong></p>
          {logged.finder_linked && <p className="mt-3 text-sm text-emerald-700">It was also sent to the finder's account.</p>}
          {logged.high_value && <p className="mt-3 text-sm text-amber-700">High-value item: the principal must also approve its release.</p>}
        </div>
        <Button type="button" className="mt-6" onClick={() => { setLogged(null); setForm(EMPTY); setPlace(EMPTY_PLACE); setPhotos([]); setValuable(false); }}>Log another item</Button>
      </Panel>
    );
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="split-form">
      <aside><Panel title="Photos"><PhotoPicker photos={photos} onChange={setPhotos} /></Panel></aside>
      <div className="space-y-5">
      <Panel title="The item">
        <div className="form-grid form-grid--two">
          <ItemNameInput id="title" label="What is it?" value={form.title} onChange={(title) => setForm((current) => ({ ...current, title }))} placeholder="e.g. Black wireless earbuds" />
          <div className="form-field">
            <label htmlFor="category">Category</label>
            <select id="category" required value={form.category} onChange={set('category')}>
              <option value="">Choose a category</option>
              {ITEM_CATEGORIES.map((category) => <option key={category}>{category}</option>)}
            </select>
          </div>
          <div className="form-field form-field--full">
            <label htmlFor="description">Description</label>
            <textarea id="description" required minLength={10} maxLength={1000} rows={3} value={form.description} onChange={set('description')} placeholder="Colour, brand, size, condition" />
          </div>
          <div className="form-field form-field--full">
            <label htmlFor="marks">Marks and contents only the owner would know</label>
            <textarea id="marks" maxLength={500} rows={2} value={form.marks} onChange={set('marks')} placeholder="Name inside, stickers, scratches, what is in the pockets" />
          </div>
          <LocationPicker buildings={buildings} value={place} onChange={setPlace} verb="found" required disabled={placesLoading} />
        </div>
        {placesError && <p className="app-error mt-3" role="alert">{placesError} <button type="button" className="underline" onClick={() => void reload()}>Try again</button></p>}
        <label className="mt-4 flex min-h-11 items-center gap-3 text-sm text-slate-800">
          <input type="checkbox" className="h-5 w-5" checked={valuable || alwaysValuable} disabled={alwaysValuable} onChange={(event) => setValuable(event.target.checked)} />
          High value{alwaysValuable ? ' (always, for this category)' : ', so the principal must also approve its release'}
        </label>
      </Panel>
      <Panel title="The finder" note="Optional, but a receipt protects both of you. Only admins and the principal can see these details.">
        <div className="form-grid form-grid--two">
          <FormInput id="finder_name" label="Name" maxLength={80} value={form.finder_name} onChange={set('finder_name')} />
          <FormInput id="finder_contact" label="Phone or room" maxLength={120} value={form.finder_contact} onChange={set('finder_contact')} />
          <FormInput id="finder_email" label="Refound email, if they have an account" type="email" maxLength={160} value={form.finder_email} onChange={set('finder_email')} />
        </div>
      </Panel>
      {error && <p className="app-error" role="alert">{error}</p>}
      <Button type="submit" loading={saving} className="w-full sm:w-auto">Log item</Button>
      </div>
    </form>
  );
};

export default LogItem;
