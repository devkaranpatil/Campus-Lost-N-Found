import { mkdir, unlink, writeFile } from 'fs/promises';
import path from 'path';
import { randomUUID } from 'crypto';
import { Jimp } from 'jimp';
import { v2 as cloudinary } from 'cloudinary';
import { AppError } from '../utils/AppError';
import type { ItemImage } from '../models/Item.model';
import { getUploadsRoot } from '../config/env';

/** Resolved per call so UPLOADS_DIR can be set after this module loads. */
const itemsDir = () => path.join(getUploadsRoot(), 'items');

/**
 * Identifies the image format from the file's leading bytes. The client's
 * filename and MIME type are never trusted: the stored extension comes from
 * the real content, so a disguised .html/.svg can't be served back.
 */
export const detectImageExtension = (buffer: Buffer): string | null => {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return '.jpg';
  }
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return '.png';
  }
  if (buffer.length >= 6 && ['GIF87a', 'GIF89a'].includes(buffer.toString('ascii', 0, 6))) {
    return '.gif';
  }
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return '.webp';
  }
  return null;
};

/**
 * 64-bit difference hash: shrink to 9x8 greyscale and record whether each
 * pixel is brighter than its right neighbour. Similar photos give hashes
 * with a small Hamming distance. Returns undefined for formats the decoder
 * can't read (e.g. WebP) - matching then just ignores the photo.
 */
export const computeImageHash = async (buffer: Buffer): Promise<string | undefined> => {
  try {
    const image = await Jimp.read(buffer);
    image.greyscale().resize({ w: 9, h: 8 });
    const { data, width } = image.bitmap;
    let bits = '';
    for (let y = 0; y < 8; y += 1) {
      for (let x = 0; x < 8; x += 1) {
        const left = data[(y * width + x) * 4];
        const right = data[(y * width + x + 1) * 4];
        bits += left > right ? '1' : '0';
      }
    }
    return BigInt(`0b${bits}`).toString(16).padStart(16, '0');
  } catch {
    return undefined;
  }
};

/** Number of differing bits between two hex hashes. */
export const hammingDistance = (a: string, b: string) => {
  let diff = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let count = 0;
  while (diff > 0n) {
    count += Number(diff & 1n);
    diff >>= 1n;
  }
  return count;
};

/**
 * Photos go to Cloudinary when CLOUDINARY_URL is set (needed on hosts with
 * an ephemeral disk, e.g. Render or Vercel), otherwise to the local uploads
 * folder. The SDK reads CLOUDINARY_URL from the environment itself.
 */
export const usingCloudinary = () => Boolean(process.env.CLOUDINARY_URL);

const CLOUDINARY_FOLDER = 'campus-lost-found/items';

const uploadToCloudinary = (buffer: Buffer) =>
  new Promise<{ secure_url: string; public_id: string }>((resolve, reject) => {
    cloudinary.uploader
      .upload_stream({ folder: CLOUDINARY_FOLDER, resource_type: 'image' }, (error, result) => {
        if (error || !result) reject(error ?? new Error('Cloudinary upload failed'));
        else resolve(result);
      })
      .end(buffer);
  });

/** Stores an uploaded image and returns its public URL, storage id and visual hash. */
export const saveItemImage = async (file: Express.Multer.File): Promise<ItemImage> => {
  const extension = detectImageExtension(file.buffer);
  if (!extension) {
    throw new AppError(400, 'Images must be JPEG, PNG, WebP or GIF files');
  }
  const hash = await computeImageHash(file.buffer);

  if (usingCloudinary()) {
    const uploaded = await uploadToCloudinary(file.buffer);
    return { url: uploaded.secure_url, publicId: uploaded.public_id, hash };
  }

  const publicId = `${randomUUID()}${extension}`;
  await mkdir(itemsDir(), { recursive: true });
  await writeFile(path.join(itemsDir(), publicId), file.buffer);

  const imageBaseUrl = process.env.IMAGE_BASE_URL || `http://localhost:${process.env.PORT || 5000}`;
  return { url: `${imageBaseUrl}/uploads/items/${publicId}`, publicId, hash };
};

/** Removes a stored item image from wherever it lives. A missing file is not an error. */
export const deleteItemImage = async (image?: Pick<ItemImage, 'url' | 'publicId'>) => {
  if (!image?.publicId) return;

  try {
    if (image.url.includes('res.cloudinary.com')) {
      await cloudinary.uploader.destroy(image.publicId);
      return;
    }
    await unlink(path.join(itemsDir(), path.basename(image.publicId)));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.error('Failed to delete image:', (error as Error).message);
    }
  }
};

/** All photos of an item, including the legacy single `image` field. */
export const itemImages = (item: { images?: ItemImage[]; image?: ItemImage }): ItemImage[] => {
  if (item.images && item.images.length > 0) return item.images;
  return item.image?.url ? [item.image] : [];
};
