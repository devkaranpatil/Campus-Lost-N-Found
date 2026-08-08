/**
 * Provides Express middleware for request security, auth, file uploads, and error handling.
 *
 * File: backend/src/middleware/upload.middleware.ts
 */

import multer from 'multer';
import { AppError } from '../utils/AppError';

const allowedMimeTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

export const uploadItemImage = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
  },
  fileFilter: (_req, file, callback) => {
    if (!allowedMimeTypes.includes(file.mimetype)) {
      callback(new AppError(400, 'Only image uploads are allowed'));
      return;
    }

    callback(null, true);
  },
});
