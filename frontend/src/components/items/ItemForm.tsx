/**
 * Reusable React UI component used by the frontend pages.
 *
 * File: frontend/src/components/items/ItemForm.tsx
 */

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import Button from '../common/Button';
import FormInput from '../common/FormInput';
import Icon from '../common/Icon';
import {
  CAMPUS_LOCATIONS,
  ITEM_CATEGORIES,
  ITEM_STATUSES,
  type Item,
  type ItemPayload,
  type ItemStatus,
  type ItemType,
} from '../../types/item';

interface ItemFormProps {
  type: ItemType;
  initialItem?: Item;
  submitting?: boolean;
  onSubmit: (payload: ItemPayload) => Promise<void>;
}

const toDateInputValue = (value?: string) => {
  if (!value) return new Date().toISOString().slice(0, 10);
  return new Date(value).toISOString().slice(0, 10);
};

const ItemForm = ({ type, initialItem, submitting = false, onSubmit }: ItemFormProps) => {
  const [title, setTitle] = useState(initialItem?.title || '');
  const [description, setDescription] = useState(initialItem?.description || '');
  const [category, setCategory] = useState(initialItem?.category || ITEM_CATEGORIES[0]);
  const [location, setLocation] = useState(initialItem?.location || CAMPUS_LOCATIONS[0]);
  const [itemDate, setItemDate] = useState(toDateInputValue(initialItem?.itemDate));
  const [status, setStatus] = useState<ItemStatus>(initialItem?.status || 'OPEN');
  const [contactInfo, setContactInfo] = useState(initialItem?.contactInfo || '');
  const [image, setImage] = useState<File | undefined>();
  const [imagePreview, setImagePreview] = useState(initialItem?.image?.url || '');
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const submitLocked = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const heading = useMemo(() => {
    if (initialItem) return `Edit ${type.toLowerCase()} report`;
    return type === 'LOST' ? 'Report a lost item' : 'Report a found item';
  }, [initialItem, type]);

  const handleImageChange = (event: ChangeEvent<HTMLInputElement>) => {
    const selectedFile = event.target.files?.[0];
    if (!selectedFile) return;

    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    const previewUrl = URL.createObjectURL(selectedFile);
    setImage(selectedFile);
    setImagePreview(previewUrl);
    setLocalPreviewUrl(previewUrl);
  };

  const removeImage = () => {
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    setImage(undefined);
    setImagePreview('');
    setLocalPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting || submitLocked.current) return;

    submitLocked.current = true;
    try {
      await onSubmit({ title, description, type, category, location, itemDate, status, contactInfo, image });
    } finally {
      submitLocked.current = false;
    }
  };

  useEffect(() => () => {
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
  }, [localPreviewUrl]);

  const actionLabel = initialItem ? 'Save report changes' : 'Publish report';

  return (
    <form onSubmit={handleSubmit}>
      <div className="report-form-heading">
        <span className="report-heading-mark"><Icon name={type === 'LOST' ? 'search' : 'sparkle'} size={21} /></span>
        <div>
          <h1>{heading}</h1>
          <p>Share enough detail to help someone recognize the item with confidence.</p>
        </div>
      </div>

      <section className="form-section">
        <p className="form-section-title"><span>01</span> Add a photo</p>
        <div className="photo-dropzone">
          {imagePreview ? (
            <div className="photo-preview">
              <img src={imagePreview} alt="Selected item preview" />
              <div className="photo-preview-actions">
                <Button type="button" variant="secondary" onClick={() => fileInputRef.current?.click()}>Change</Button>
                <Button type="button" variant="secondary" onClick={removeImage}>Remove</Button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => fileInputRef.current?.click()} className="photo-dropzone-content">
              <span className="photo-dropzone-icon"><Icon name="sparkle" size={19} /></span>
              <strong>Drop in a clear photo</strong>
              <small>JPG, PNG, WEBP, or GIF · up to 5 MB</small>
            </button>
          )}
          <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={handleImageChange} className="hidden" />
        </div>
      </section>

      <section className="form-section">
        <p className="form-section-title"><span>02</span> Item details</p>
        <div className="form-grid form-grid--two">
          <div className="form-field form-field--full">
            <FormInput id="title" label="What should people look for?" required minLength={3} maxLength={100} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Black Boat earbuds" />
          </div>
          <div className="form-field">
            <label htmlFor="category">Category</label>
            <select id="category" value={category} onChange={(event) => setCategory(event.target.value as typeof category)}>
              {ITEM_CATEGORIES.map((itemCategory) => <option key={itemCategory} value={itemCategory}>{itemCategory}</option>)}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="location">Where was it {type === 'LOST' ? 'lost' : 'found'}?</label>
            <select id="location" value={location} onChange={(event) => setLocation(event.target.value as typeof location)}>
              {CAMPUS_LOCATIONS.map((campusLocation) => <option key={campusLocation} value={campusLocation}>{campusLocation}</option>)}
            </select>
          </div>
          <div className="form-field">
            <FormInput id="itemDate" label={type === 'LOST' ? 'Date lost' : 'Date found'} type="date" required value={itemDate} onChange={(event) => setItemDate(event.target.value)} />
          </div>
          <div className="form-field">
            <label htmlFor="status">Report status</label>
            <select id="status" value={status} onChange={(event) => setStatus(event.target.value as ItemStatus)}>
              {ITEM_STATUSES.map((itemStatus) => <option key={itemStatus} value={itemStatus}>{itemStatus[0]}{itemStatus.slice(1).toLowerCase()}</option>)}
            </select>
          </div>
          <div className="form-field form-field--full">
            <label htmlFor="description">Helpful details</label>
            <textarea id="description" required minLength={10} maxLength={1000} rows={6} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Color, brand, unique marks, and exactly where it was lost or found…" />
          </div>
        </div>
      </section>

      <section className="form-section">
        <p className="form-section-title"><span>03</span> Contact &amp; publish</p>
        <div className="form-grid">
          <FormInput id="contactInfo" label="Best way to reach you" required maxLength={160} value={contactInfo} onChange={(event) => setContactInfo(event.target.value)} placeholder="Email, phone number, or hostel room" />
        </div>
      </section>

      <div className="form-actions">
        <Button type="submit" loading={submitting} disabled={submitting} icon={<Icon name="arrow-right" size={16} />} iconPosition="end">{actionLabel}</Button>
      </div>
    </form>
  );
};

export default ItemForm;
