import { Router } from 'express';
import {
  acceptClaim,
  completeHandover,
  createClaim,
  getClaimMessages,
  getClaimsForItem,
  getMyClaims,
  rejectClaim,
  sendClaimMessage,
  withdrawClaim,
} from '../controllers/claim.controller';
import { protect, requireVerifiedEmail } from '../middleware/auth.middleware';
import { rateLimit } from '../middleware/requestSecurity.middleware';

const router = Router();

// Pickup codes are short, so guess attempts are capped per IP.
const pickupLimiter = rateLimit(15 * 60 * 1000, 30);
const messageLimiter = rateLimit(60 * 1000, 30);

router.use(protect);

router.post('/', requireVerifiedEmail, createClaim);
router.get('/my', getMyClaims);
router.get('/item/:itemId', getClaimsForItem);
router.patch('/:id/accept', acceptClaim);
router.patch('/:id/reject', rejectClaim);
router.post('/:id/complete', pickupLimiter, completeHandover);
router.get('/:id/messages', getClaimMessages);
router.post('/:id/messages', messageLimiter, requireVerifiedEmail, sendClaimMessage);
router.delete('/:id', withdrawClaim);

export default router;
