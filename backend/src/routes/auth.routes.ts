import { Router } from 'express';
import {
  register,
  login,
  refresh,
  getSession,
  logout,
  getMe,
} from '../controllers/auth.controller';
import { protect } from '../middleware/auth.middleware';

const router = Router();

router.post('/register', register);
router.post('/login', login);
router.post('/refresh', refresh);
router.get('/session', getSession);
router.post('/logout', logout);
router.get('/me', protect, getMe);

export default router;
