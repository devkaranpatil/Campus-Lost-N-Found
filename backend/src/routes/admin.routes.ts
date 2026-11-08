import { Router } from 'express';
import {
  getAdminStats,
  getModerationReports,
  resolveModerationReport,
} from '../controllers/moderation.controller';
import {
  completePickup,
  disposeItem,
  getAnalytics,
  getAuditLog,
  lookupPickup,
  markAtDesk,
} from '../controllers/admin.controller';
import {
  getUserHistory,
  listUsers,
  setUserRole,
  setUserSuspension,
} from '../controllers/users.controller';
import { authorize, protect } from '../middleware/auth.middleware';
import { rateLimit } from '../middleware/requestSecurity.middleware';

const router = Router();

// Every route below requires a signed-in admin.
router.use(protect, authorize('ADMIN'));

const pickupLimiter = rateLimit(15 * 60 * 1000, 60);

router.get('/stats', getAdminStats);
router.get('/reports', getModerationReports);
router.patch('/reports/:id', resolveModerationReport);
router.get('/pickup/:code', pickupLimiter, lookupPickup);
router.post('/pickup/:code/complete', pickupLimiter, completePickup);
router.patch('/items/:id/desk', markAtDesk);
router.patch('/items/:id/dispose', disposeItem);
router.get('/analytics', getAnalytics);
router.get('/audit', getAuditLog);
router.get('/users', listUsers);
router.get('/users/:id', getUserHistory);
router.patch('/users/:id/role', setUserRole);
router.patch('/users/:id/suspend', setUserSuspension);

export default router;
