import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { MAX_ITEM_PHOTOS } from '../../types/item';
import Button from '../common/Button';
import Icon from '../common/Icon';

const Preview = ({ file, onRemove }: { file: File; onRemove: () => void }) => {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return (
    <li className="relative aspect-square overflow-hidden rounded-lg border border-slate-200">
      {url && <img src={url} alt="Photo to upload" className="h-full w-full object-cover" />}
      <button type="button" onClick={onRemove} className="absolute right-1 top-1 rounded-full bg-white p-2.5 text-slate-800 shadow" aria-label="Remove photo"><Icon name="close" size={16} /></button>
    </li>
  );
};

/** One to four photos, from the camera first because guards work on a phone. */
const PhotoPicker = ({ photos, onChange }: { photos: File[]; onChange: (photos: File[]) => void }) => {
  const camera = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const add = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(event.target.files ?? []);
    event.target.value = '';
    onChange([...photos, ...picked].slice(0, MAX_ITEM_PHOTOS));
  };
  const full = photos.length >= MAX_ITEM_PHOTOS;
  return (
    <div>
      {photos.length > 0 && (
        <ul className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {photos.map((file, index) => <Preview key={`${file.name}-${file.lastModified}-${index}`} file={file} onRemove={() => onChange(photos.filter((_, i) => i !== index))} />)}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" disabled={full} onClick={() => camera.current?.click()}>Take a photo</Button>
        <Button type="button" variant="secondary" disabled={full} onClick={() => files.current?.click()}>Choose photos</Button>
      </div>
      <p className="mt-2 text-sm text-slate-500">1 to {MAX_ITEM_PHOTOS} photos. Only staff, and the owner once approved, can see them.</p>
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={add} aria-label="Take a photo of the item" />
      <input ref={files} type="file" accept="image/*" multiple className="hidden" onChange={add} aria-label="Choose photos of the item" data-testid="desk-photos" />
    </div>
  );
};

export default PhotoPicker;
