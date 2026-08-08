/**
 * Declares Express API routes for item.
 *
 * File: backend/src/routes/item.routes.ts
 */

import { Router } from 'express';
import {
  createItem,
  deleteItem,
  getItemById,
  getItems,
  getMyItems,
  getRecentItems,
  markItemReturned,
  searchItems,
  updateItem,
  updateItemStatus,
} from '../controllers/item.controller';
import { createModerationReport } from '../controllers/moderation.controller';
import { protect } from '../middleware/auth.middleware';
import { uploadItemImage } from '../middleware/upload.middleware';

const router = Router();

router.get('/', getItems);
router.get('/recent', getRecentItems);
router.get('/search', searchItems);
router.get('/my', protect, getMyItems);
router.post('/', protect, uploadItemImage.single('image'), createItem);
router.get('/:id', getItemById);
router.patch('/:id', protect, uploadItemImage.single('image'), updateItem);
router.patch('/:id/status', protect, updateItemStatus);
router.patch('/:id/return', protect, markItemReturned);
router.post('/:id/report', protect, createModerationReport);
router.delete('/:id', protect, deleteItem);

export default router;
