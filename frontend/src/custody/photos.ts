const MAX_SIDE = 1600;
const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * Makes a phone photo small enough to upload. Redrawing it also drops hidden
 * data such as the place it was taken.
 */
export const shrinkPhoto = async (file: File): Promise<Blob> => {
  try {
    const image = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no canvas');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.85));
    if (blob) return blob;
  } catch {
    // Fall through to the original file if the browser can't redraw it.
  }
  if (ACCEPTED.includes(file.type) && file.size <= MAX_BYTES) return file;
  throw new Error(`"${file.name}" can't be used. Choose a JPG, PNG or WEBP photo under 5 MB.`);
};
