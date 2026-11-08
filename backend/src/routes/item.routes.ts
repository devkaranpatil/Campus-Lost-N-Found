import { Router } from 'express';
import {
  createItem,
  deleteItem,
  getItemById,
  getItems,
  getMapSummary,
  getMyItems,
  getRecentItems,
  markItemReturned,
  renewItem,
  searchItems,
  updateItem,
  updateItemStatus,
} from '../controllers/item.controller';
import { createModerationReport } from '../controllers/moderation.controller';
import { optionalAuth, protect, requireVerifiedEmail } from '../middleware/auth.middleware';
import { uploadItemImages } from '../middleware/upload.middleware';

const router = Router();

// Public reads use optionalAuth so owners and guards get private fields.
router.get('/', optionalAuth, getItems);
router.get('/recent', optionalAuth, getRecentItems);
router.get('/search', optionalAuth, searchItems);
router.get('/map-summary', getMapSummary);
router.get('/my', protect, getMyItems);
router.post('/', protect, requireVerifiedEmail, uploadItemImages, createItem);
router.get('/:id', optionalAuth, getItemById);
router.patch('/:id', protect, uploadItemImages, updateItem);
router.patch('/:id/status', protect, updateItemStatus);
router.patch('/:id/renew', protect, renewItem);
router.patch('/:id/return', protect, markItemReturned);
router.post('/:id/report', protect, createModerationReport);
router.delete('/:id', protect, deleteItem);

export default router;
