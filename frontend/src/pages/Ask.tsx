import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import type { AssistantDraft } from '../api/assistant';
import { sendRequest } from '../api/requests';
import { getSavedContact } from '../api/settings';
import { resolveAreaId } from '../campus/selection';
import LocationPicker from '../components/campus/LocationPicker';
import EmptyState from '../components/common/EmptyState';
import Button from '../components/common/Button';
import FormInput from '../components/common/FormInput';
import Icon from '../components/common/Icon';
import ItemNameInput from '../components/common/ItemNameInput';
import PageHeader from '../components/common/PageHeader';
import Panel from '../components/common/Panel';
import DescribeBox from '../components/requests/DescribeBox';
import { today } from '../custody/format';
import { useAuth } from '../hooks/useAuth';
import { useCampusStructure } from '../hooks/useCampusStructure';
import { EMPTY_PLACE, type PlaceValue } from '../types/campus';
import { ITEM_CATEGORIES, type ItemCategory } from '../types/item';
import { getErrorMessage } from '../utils/getErrorMessage';

/** A student asks whether something they lost is at the desk. */
const Ask = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { buildings, loading: placesLoading, error: placesError, reload: reloadPlaces } = useCampusStructure({ fresh: true });
  const [form, setForm] = useState({
    title: '', category: '' as ItemCategory | '', description: '', lost_on: today(), roll_number: '', contact_number: '',
  });
  const [place, setPlace] = useState<PlaceValue>(EMPTY_PLACE);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const locked = useRef(false);
  const set = (field: keyof typeof form) => (event: { target: { value: string } }) => setForm((current) => ({ ...current, [field]: event.target.value }));

  // Saved under Settings > Profile. Never replaces something already typed.
  useEffect(() => {
    getSavedContact().then((saved) => setForm((current) => ({
      ...current, roll_number: current.roll_number || saved.roll_number, contact_number: current.contact_number || saved.contact_number,
    }))).catch(() => undefined);
  }, []);

  // The describe box names an area; look up its id once the campus has loaded.
  const pendingArea = useRef<string | undefined>(undefined);
  const fill = (draft: AssistantDraft) => {
    setForm((current) => ({
      ...current, title: draft.title ?? current.title, category: draft.category ?? current.category,
      description: draft.description ?? current.description, lost_on: draft.itemDate ?? current.lost_on,
    }));
    if (!draft.building) return;
    pendingArea.current = draft.area;
    const level = draft.level ?? null;
    setPlace({ ...EMPTY_PLACE, buildingCode: draft.building, floorLevel: level, areaId: draft.area && buildings.length ? resolveAreaId(buildings, draft.building, level, draft.area) ?? null : null });
  };
  useEffect(() => {
    if (!pendingArea.current || buildings.length === 0) return;
    const areaId = resolveAreaId(buildings, place.buildingCode, place.floorLevel, pendingArea.current);
    pendingArea.current = undefined;
    if (areaId) setPlace((current) => ({ ...current, areaId }));
  }, [buildings, place.buildingCode, place.floorLevel]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (locked.current) return;
    locked.current = true;
    setSending(true);
    setError('');
    try {
      const { request_id } = await sendRequest({
        ...form, category: form.category as ItemCategory, building_code: place.buildingCode, floor_level: place.floorLevel, area_id: place.areaId,
      });
      navigate(`/requests/${request_id}`, { replace: true });
    } catch (err) {
      setError(getErrorMessage(err, 'Your request could not be sent. Please try again.'));
    } finally {
      locked.current = false;
      setSending(false);
    }
  };

  if (user?.suspended) return (
    <main className="app-page">
      <section className="page-frame max-w-4xl">
        <PageHeader title="Ask about a lost item" />
        <EmptyState icon="shield" title="You can't send requests while suspended" message="Contact the college office to have your account reinstated." />
      </section>
    </main>
  );

  return (
    <main className="app-page">
      <section className="page-frame max-w-4xl">
      <PageHeader title="Ask about a lost item" subtitle="Only the college sees this. We check it against what is at the guard desk and tell you what happens next." />
      <DescribeBox onDraft={fill} />
      <form className="space-y-5" onSubmit={(event) => void submit(event)}>
        <Panel title="What you lost">
          <div className="form-grid form-grid--two">
            <div className="form-field form-field--full">
              <ItemNameInput id="title" label="What is it?" value={form.title} onChange={(title) => setForm((current) => ({ ...current, title }))} placeholder="e.g. Black boAt earbuds" />
            </div>
            <div className="form-field">
              <label htmlFor="category">Category</label>
              <select id="category" required value={form.category} onChange={set('category')}>
                <option value="">Choose a category</option>
                {ITEM_CATEGORIES.map((category) => <option key={category}>{category}</option>)}
              </select>
            </div>
            <FormInput id="lost_on" label="Date lost" type="date" required max={today()} value={form.lost_on} onChange={set('lost_on')} />
            <div className="form-field form-field--full">
              <label htmlFor="description">Describe it</label>
              <textarea id="description" required minLength={10} maxLength={1000} rows={5} value={form.description} onChange={set('description')} placeholder="Colour, brand, size, and what makes it yours" />
            </div>
          </div>
        </Panel>

        <Panel title="Where you lost it">
          <div className="form-grid form-grid--two">
            <LocationPicker buildings={buildings} value={place} onChange={setPlace} verb="lost" required disabled={placesLoading} />
          </div>
          {placesError && <p className="app-error mt-3" role="alert">{placesError} <button type="button" className="underline" onClick={() => void reloadPlaces()}>Try again</button></p>}
        </Panel>

        <Panel title="How the college can reach you">
          <div className="form-grid form-grid--two">
            <FormInput id="roll_number" label="Roll number" required maxLength={40} value={form.roll_number} onChange={set('roll_number')} />
            <FormInput id="contact_number" label="Contact number" type="tel" required minLength={5} maxLength={40} value={form.contact_number} onChange={set('contact_number')} />
          </div>
        </Panel>

        {error && <p className="app-error" role="alert">{error}</p>}
        <div className="flex justify-end">
          <Button type="submit" loading={sending} icon={<Icon name="arrow-right" size={16} />} iconPosition="end">Send request</Button>
        </div>
      </form>
      </section>
    </main>
  );
};

export default Ask;
