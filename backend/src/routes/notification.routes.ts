import { Router } from 'express';
import {
  getMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  streamNotifications,
  getPushKey,
  subscribePush,
  unsubscribePush,
} from '../controllers/notification.controller';
import { protect } from '../middleware/auth.middleware';

const router = Router();
router.use(protect);
router.get('/', getMyNotifications);
router.get('/stream', streamNotifications);
router.get('/push/key', getPushKey);
router.post('/push/subscribe', subscribePush);
router.post('/push/unsubscribe', unsubscribePush);
router.patch('/read-all', markAllNotificationsRead);
router.patch('/:id/read', markNotificationRead);

export default router;
