import { Router } from 'express';
import { assistantMessage } from '../controllers/assistant.controller';
import { optionalAuth } from '../middleware/auth.middleware';
import { rateLimit } from '../middleware/requestSecurity.middleware';

const router = Router();

router.post('/message', rateLimit(60 * 1000, 30), optionalAuth, assistantMessage);

export default router;
