import 'dotenv/config';
import { v2 as cloudinary } from 'cloudinary';
import { AppError } from '../utils/AppError';

const requiredCloudinaryVars = [
  'CLOUDINARY_CLOUD_NAME',
  'CLOUDINARY_API_KEY',
  'CLOUDINARY_API_SECRET',
] as const;

export const isCloudinaryConfigured = () => {
  return requiredCloudinaryVars.every((key) => Boolean(process.env[key]));
};

export const assertCloudinaryConfigured = () => {
  if (!isCloudinaryConfigured()) {
    // AppError (not a plain Error) so errorHandler surfaces this message
    // to the client instead of masking it behind "Internal server error".
    throw new AppError(
      500,
      'Image upload is not configured on the server. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.'
    );
  }
};

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

export default cloudinary;
