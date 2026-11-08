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
  MAX_ITEM_IMAGES,
  getItemImages,
  type Item,
  type ItemImage,
  type ItemPayload,
  type ItemType,
} from '../../types/item';

interface ItemFormProps {
  type: ItemType;
  initialItem?: Item;
  /** Starting values for a new report (from the chat helper). */
  prefill?: Partial<Pick<ItemPayload, 'title' | 'description' | 'category' | 'location' | 'itemDate'>>;
  submitting?: boolean;
  onSubmit: (payload: ItemPayload) => Promise<void>;
}

const toDateInputValue = (value?: string) => {
  if (!value) return new Date().toISOString().slice(0, 10);
  return new Date(value).toISOString().slice(0, 10);
};

const ItemForm = ({ type, initialItem, prefill, submitting = false, onSubmit }: ItemFormProps) => {
  const [title, setTitle] = useState(initialItem?.title || prefill?.title || '');
  const [description, setDescription] = useState(initialItem?.description || prefill?.description || '');
  const [category, setCategory] = useState(initialItem?.category || prefill?.category || ITEM_CATEGORIES[0]);
  const [location, setLocation] = useState(initialItem?.location || prefill?.location || CAMPUS_LOCATIONS[0]);
  const [itemDate, setItemDate] = useState(toDateInputValue(initialItem?.itemDate || prefill?.itemDate));
  const [contactInfo, setContactInfo] = useState(initialItem?.contactInfo || '');
  // Photos already saved on the report, and new ones picked in this form.
  const [existingImages, setExistingImages] = useState<ItemImage[]>(initialItem ? getItemImages(initialItem) : []);
  const [removedImageIds, setRemovedImageIds] = useState<string[]>([]);
  const [newPhotos, setNewPhotos] = useState<{ file: File; url: string }[]>([]);
  const [verificationQuestion, setVerificationQuestion] = useState(initialItem?.verificationQuestion || '');
  const [verificationSecret, setVerificationSecret] = useState(initialItem?.verificationSecret || '');
  const submitLocked = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const previewUrls = useRef<string[]>([]);
  const photoCount = existingImages.length + newPhotos.length;
  const canAddPhoto = photoCount < MAX_ITEM_IMAGES;

  const heading = useMemo(() => {
    if (initialItem) return `Edit ${type.toLowerCase()} report`;
    return type === 'LOST' ? 'Report a lost item' : 'Report a found item';
  }, [initialItem, type]);

  const handleImageChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []).slice(0, MAX_ITEM_IMAGES - photoCount);
    event.target.value = '';
    if (files.length === 0) return;
    const added = files.map((file) => {
      const url = URL.createObjectURL(file);
      previewUrls.current.push(url);
      return { file, url };
    });
    setNewPhotos((current) => [...current, ...added]);
  };

  const removeExistingImage = (publicId: string) => {
    setExistingImages((current) => current.filter((image) => image.publicId !== publicId));
    setRemovedImageIds((current) => [...current, publicId]);
  };

  const removeNewPhoto = (url: string) => {
    URL.revokeObjectURL(url);
    setNewPhotos((current) => current.filter((photo) => photo.url !== url));
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting || submitLocked.current) return;

    submitLocked.current = true;
    try {
      await onSubmit({
        title,
        description,
        type,
        category,
        location,
        itemDate,
        contactInfo,
        // Ownership questions are for found items; sending '' clears them.
        ...(type === 'FOUND' ? { verificationQuestion, verificationSecret } : {}),
        images: newPhotos.map((photo) => photo.file),
        removeImageIds: removedImageIds,
      });
    } finally {
      submitLocked.current = false;
    }
  };

  useEffect(() => {
    const urls = previewUrls.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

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
        <p className="form-section-title"><span>01</span> Add photos</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {existingImages.map((image) => (
            <div key={image.publicId} className="relative aspect-square overflow-hidden rounded-lg border border-slate-200">
              <img src={image.url} alt="Saved photo" className="h-full w-full object-cover" />
              <button type="button" onClick={() => removeExistingImage(image.publicId)} className="absolute right-1 top-1 rounded-full bg-white/90 p-1 text-slate-800 shadow" aria-label="Remove photo">
                <Icon name="close" size={14} />
              </button>
            </div>
          ))}
          {newPhotos.map((photo) => (
            <div key={photo.url} className="relative aspect-square overflow-hidden rounded-lg border border-slate-200">
              <img src={photo.url} alt="New photo preview" className="h-full w-full object-cover" />
              <button type="button" onClick={() => removeNewPhoto(photo.url)} className="absolute right-1 top-1 rounded-full bg-white/90 p-1 text-slate-800 shadow" aria-label="Remove photo">
                <Icon name="close" size={14} />
              </button>
            </div>
          ))}
          {canAddPhoto && (
            <div className="photo-dropzone col-span-2 flex flex-col gap-2 sm:col-span-2">
              <button type="button" onClick={() => fileInputRef.current?.click()} className="photo-dropzone-content">
                <span className="photo-dropzone-icon"><Icon name="sparkle" size={19} /></span>
                <strong>{photoCount === 0 ? 'Add clear photos' : 'Add another photo'}</strong>
                <small>Up to {MAX_ITEM_IMAGES} · JPG, PNG, WEBP or GIF · 5 MB each</small>
              </button>
              <Button type="button" variant="secondary" onClick={() => cameraInputRef.current?.click()}>Take a photo</Button>
            </div>
          )}
        </div>
        <input ref={fileInputRef} type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif" onChange={handleImageChange} className="hidden" />
        <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" onChange={handleImageChange} className="hidden" />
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
          <div className="form-field form-field--full">
            <label htmlFor="description">Helpful details</label>
            <textarea id="description" required minLength={10} maxLength={1000} rows={6} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Color, brand, unique marks, and exactly where it was lost or found…" />
          </div>
        </div>
      </section>

      {type === 'FOUND' && (
        <section className="form-section">
          <p className="form-section-title"><span>03</span> Ownership check (optional)</p>
          <p className="mb-3 text-sm text-slate-600">Ask something only the real owner would know. Claimants must answer it; only you and campus guards see the expected answer.</p>
          <div className="form-grid form-grid--two">
            <FormInput id="verificationQuestion" label="Question for claimants" maxLength={200} value={verificationQuestion} onChange={(event) => setVerificationQuestion(event.target.value)} placeholder="e.g. What's the lock-screen wallpaper?" />
            <FormInput id="verificationSecret" label="Expected answer (private)" maxLength={200} required={Boolean(verificationQuestion.trim())} value={verificationSecret} onChange={(event) => setVerificationSecret(event.target.value)} placeholder="e.g. A golden retriever" />
          </div>
        </section>
      )}

      <section className="form-section">
        <p className="form-section-title"><span>{type === 'FOUND' ? '04' : '03'}</span> Contact &amp; publish</p>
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
