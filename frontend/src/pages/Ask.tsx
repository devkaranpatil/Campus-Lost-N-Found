import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { AssistantDraft } from '../api/assistant';
import { sendRequest } from '../api/requests';
import { resolveAreaId } from '../campus/selection';
import LocationPicker from '../components/campus/LocationPicker';
import Button from '../components/common/Button';
import FormInput from '../components/common/FormInput';
import Icon from '../components/common/Icon';
import { today } from '../custody/format';
import { useCampusStructure } from '../hooks/useCampusStructure';
import { EMPTY_PLACE, type PlaceValue } from '../types/campus';
import { ITEM_CATEGORIES, type ItemCategory } from '../types/item';
import { getErrorMessage } from '../utils/getErrorMessage';

/** A student asks whether something they lost is at the desk. */
const Ask = () => {
  const navigate = useNavigate();
  // Details picked out by the chat helper, if the student came from there.
  const prefill = (useLocation().state as { prefill?: AssistantDraft } | null)?.prefill;
  const { buildings, loading: placesLoading, error: placesError, reload: reloadPlaces } = useCampusStructure({ fresh: true });
  const [form, setForm] = useState({
    title: prefill?.title ?? '', category: prefill?.category ?? ('' as ItemCategory | ''), description: prefill?.description ?? '',
    lost_on: prefill?.itemDate ?? today(), roll_number: '', contact_number: '',
  });
  const [place, setPlace] = useState<PlaceValue>({ ...EMPTY_PLACE, buildingCode: prefill?.building ?? '', floorLevel: prefill?.level ?? null });
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const locked = useRef(false);
  const set = (field: keyof typeof form) => (event: { target: { value: string } }) => setForm((current) => ({ ...current, [field]: event.target.value }));

  // The chat helper names an area; look up its id once the campus has loaded.
  const pendingArea = useRef(prefill?.area);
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

  return (
    <main className="app-page">
      <form className="report-surface mx-auto" onSubmit={(event) => void submit(event)}>
        <div className="report-form-heading">
          <span className="report-heading-mark"><Icon name="search" size={21} /></span>
          <div>
            <h1>Ask about a lost item</h1>
            <p>Only the college sees this. We check it against what is at the guard desk and tell you what happens next.</p>
          </div>
        </div>

        <section className="form-section">
          <p className="form-section-title"><span>1</span> What you lost</p>
          <div className="form-grid form-grid--two">
            <div className="form-field form-field--full">
              <FormInput id="title" label="What is it?" required minLength={3} maxLength={100} value={form.title} onChange={set('title')} placeholder="e.g. Black boAt earbuds" />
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
        </section>

        <section className="form-section">
          <p className="form-section-title"><span>2</span> Where you lost it</p>
          <div className="form-grid form-grid--two">
            <LocationPicker buildings={buildings} value={place} onChange={setPlace} verb="lost" required disabled={placesLoading} />
          </div>
          {placesError && <p className="app-error mt-3" role="alert">{placesError} <button type="button" className="underline" onClick={() => void reloadPlaces()}>Try again</button></p>}
        </section>

        <section className="form-section">
          <p className="form-section-title"><span>3</span> How the college can reach you</p>
          <div className="form-grid form-grid--two">
            <FormInput id="roll_number" label="Roll number" required maxLength={40} value={form.roll_number} onChange={set('roll_number')} />
            <FormInput id="contact_number" label="Contact number" type="tel" required minLength={5} maxLength={40} value={form.contact_number} onChange={set('contact_number')} />
          </div>
        </section>

        {error && <p className="app-error mt-6" role="alert">{error}</p>}
        <div className="form-actions mt-6">
          <Button type="submit" loading={sending} icon={<Icon name="arrow-right" size={16} />} iconPosition="end">Send request</Button>
        </div>
      </form>
    </main>
  );
};

export default Ask;
