import { useState } from 'react';
import { askCorrection } from '../../api/desk';
import { samePlace } from '../../campus/selection';
import { useCampusStructure } from '../../hooks/useCampusStructure';
import type { PlaceValue } from '../../types/campus';
import type { CorrectionChanges, DeskItemWithDetails } from '../../types/custody';
import { ITEM_CATEGORIES, type ItemCategory } from '../../types/item';
import LocationPicker from '../campus/LocationPicker';
import ItemNameInput from '../common/ItemNameInput';
import ReasonDialog from '../common/ReasonDialog';

/** A guard proposes a correction. Nothing changes until an admin approves it. */
const CorrectionForm = ({ item, onClose, onSent }: { item: DeskItemWithDetails; onClose: () => void; onSent: () => void }) => {
  const before = { title: item.title, category: item.category, description: item.details?.description ?? '', marks: item.details?.marks ?? '' };
  const placeBefore: PlaceValue = { buildingCode: item.building_code ?? '', floorLevel: item.floor_level, areaId: item.area_id };
  const [form, setForm] = useState(before);
  const [place, setPlace] = useState(placeBefore);
  const { buildings, loading } = useCampusStructure();
  const set = (field: keyof typeof form) => (event: { target: { value: string } }) => setForm((current) => ({ ...current, [field]: event.target.value }));

  const send = async (reason: string) => {
    const changes: CorrectionChanges = {};
    for (const field of ['title', 'description', 'marks'] as const) if (form[field].trim() !== before[field]) changes[field] = form[field].trim();
    if (form.category !== before.category) changes.category = form.category;
    if (!samePlace(place, placeBefore)) Object.assign(changes, { building_code: place.buildingCode, floor_level: place.floorLevel, area_id: place.areaId });
    if (Object.keys(changes).length === 0) throw new Error('Change something first');
    await askCorrection(item.id, changes, reason);
    onSent();
  };

  return (
    <ReasonDialog title={`Correct item ${item.tag}`} note="An admin checks the change before it is made. The log keeps the old and new details." confirmLabel="Ask for correction" onConfirm={send} onClose={onClose}>
      <ItemNameInput id="fix-title" label="Title" value={form.title} onChange={(title) => setForm((current) => ({ ...current, title }))} />
      <div className="form-field">
        <label htmlFor="fix-category">Category</label>
        <select id="fix-category" value={form.category} onChange={(event) => setForm((current) => ({ ...current, category: event.target.value as ItemCategory }))}>
          {ITEM_CATEGORIES.map((category) => <option key={category}>{category}</option>)}
        </select>
      </div>
      <div className="form-field"><label htmlFor="fix-description">Description</label><textarea id="fix-description" required minLength={10} maxLength={1000} rows={3} value={form.description} onChange={set('description')} /></div>
      <div className="form-field"><label htmlFor="fix-marks">Marks and contents</label><textarea id="fix-marks" maxLength={500} rows={2} value={form.marks} onChange={set('marks')} /></div>
      <LocationPicker buildings={buildings} value={place} onChange={setPlace} verb="found" required disabled={loading} />
    </ReasonDialog>
  );
};

export default CorrectionForm;
