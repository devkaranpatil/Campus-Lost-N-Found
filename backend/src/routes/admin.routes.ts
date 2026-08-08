/**
 * Declares Express API routes for admin.
 *
 * File: backend/src/routes/admin.routes.ts
 */

import { Router } from 'express';
import {
  getAdminStats,
  getModerationReports,
  resolveModerationReport,
} from '../controllers/moderation.controller';
import { authorize, protect } from '../middleware/auth.middleware';

const router = Router();

// Every route below requires a signed-in admin.
router.use(protect, authorize('ADMIN'));

router.get('/stats', getAdminStats);
router.get('/reports', getModerationReports);
router.patch('/reports/:id', resolveModerationReport);

export default router;
