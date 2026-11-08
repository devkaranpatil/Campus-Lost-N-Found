import multer from 'multer';
import { AppError } from '../utils/AppError';
import { MAX_ITEM_IMAGES } from '../models/Item.model';

const allowedMimeTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: MAX_ITEM_IMAGES,
  },
  fileFilter: (_req, file, callback) => {
    if (!allowedMimeTypes.includes(file.mimetype)) {
      callback(new AppError(400, 'Only image uploads are allowed'));
      return;
    }

    callback(null, true);
  },
});

/** Accepts up to MAX_ITEM_IMAGES photos as `images`, plus the legacy single `image` field. */
export const uploadItemImages = upload.fields([
  { name: 'images', maxCount: MAX_ITEM_IMAGES },
  { name: 'image', maxCount: 1 },
]);

/** Flattens the uploaded files from either field into one list. */
export const getUploadedImages = (files: Express.Request['files']): Express.Multer.File[] => {
  if (!files) return [];
  if (Array.isArray(files)) return files;
  return [...(files.images ?? []), ...(files.image ?? [])];
};
