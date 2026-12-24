import { getPhotoUrls } from '../../api/desk';
import { useLoad } from '../../hooks/useLoad';
import type { PhotoRef } from '../../types/custody';
import Icon from './Icon';

interface PrivatePhotosProps { photos: PhotoRef[]; alt: string; /** Only the first photo, small. */ thumbnail?: boolean }

/** Photos from the private bucket, shown through links that expire. */
const PrivatePhotos = ({ photos, alt, thumbnail = false }: PrivatePhotosProps) => {
  const wanted = thumbnail ? photos.slice(0, 1) : photos;
  const { data: urls, error } = useLoad(() => getPhotoUrls(wanted), wanted.map((photo) => photo.path).join());
  if (thumbnail) {
    return urls?.[0]
      ? <img src={urls[0]} alt={alt} className="h-14 w-14 shrink-0 rounded-lg object-cover" />
      : <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500"><Icon name="box" size={20} /></span>;
  }
  if (error) return <p className="text-sm text-red-600">The photos could not be loaded.</p>;
  if (!urls) return <div className="h-32 animate-pulse rounded-lg bg-slate-100" role="status" aria-label="Loading photos" />;
  if (urls.length === 0) return <p className="text-sm text-slate-500">No photos.</p>;
  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {urls.map((url, index) => (
        <li key={url}>
          <a href={url} target="_blank" rel="noreferrer">
            <img src={url} alt={urls.length > 1 ? `${alt}, photo ${index + 1}` : alt} className="aspect-square w-full rounded-lg border border-slate-200 object-cover" />
          </a>
        </li>
      ))}
    </ul>
  );
};

export default PrivatePhotos;
