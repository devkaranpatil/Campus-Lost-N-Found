/**
 * Declares Express API routes for claim.
 *
 * File: backend/src/routes/claim.routes.ts
 */

import { Router } from 'express';
import {
  acceptClaim,
  createClaim,
  getClaimsForItem,
  getMyClaims,
  rejectClaim,
  withdrawClaim,
} from '../controllers/claim.controller';
import { protect } from '../middleware/auth.middleware';

const router = Router();

router.use(protect);

router.post('/', createClaim);
router.get('/my', getMyClaims);
router.get('/item/:itemId', getClaimsForItem);
router.patch('/:id/accept', acceptClaim);
router.patch('/:id/reject', rejectClaim);
router.delete('/:id', withdrawClaim);

export default router;
