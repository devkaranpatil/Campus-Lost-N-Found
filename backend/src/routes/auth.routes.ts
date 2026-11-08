import { Router } from 'express';
import {
  register,
  login,
  refresh,
  logout,
  getMe,
  verifyEmail,
  resendVerification,
  forgotPassword,
  resetPassword,
  updateProfile,
  changePassword,
  getAlertPreferences,
  updateAlertPreferences,
  exportMyData,
  deleteMyAccount,
} from '../controllers/auth.controller';
import { protect } from '../middleware/auth.middleware';
import { rateLimit } from '../middleware/requestSecurity.middleware';

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

const router = Router();

// Password endpoints get a tight per-IP budget against brute forcing;
// refresh runs on every page load, so it gets a looser one. Email-sending
// endpoints get their own small budget so they can't be used to spam.
// AUTH_RATE_LIMIT exists for test suites that sign many accounts in from one IP.
const credentialLimiter = rateLimit(FIFTEEN_MINUTES_MS, Number(process.env.AUTH_RATE_LIMIT) || 20);
const refreshLimiter = rateLimit(FIFTEEN_MINUTES_MS, 120);
const emailLimiter = rateLimit(FIFTEEN_MINUTES_MS, 5);
const tokenLimiter = rateLimit(FIFTEEN_MINUTES_MS, 20);

router.post('/register', credentialLimiter, register);
router.post('/login', credentialLimiter, login);
router.post('/refresh', refreshLimiter, refresh);
router.post('/logout', refreshLimiter, logout);
router.get('/me', protect, getMe);
router.patch('/me', protect, updateProfile);
router.delete('/me', credentialLimiter, protect, deleteMyAccount);
router.post('/change-password', credentialLimiter, protect, changePassword);
router.get('/me/preferences', protect, getAlertPreferences);
router.patch('/me/preferences', protect, updateAlertPreferences);
router.get('/me/export', protect, exportMyData);
router.post('/verify-email', tokenLimiter, verifyEmail);
router.post('/resend-verification', emailLimiter, protect, resendVerification);
router.post('/forgot-password', emailLimiter, forgotPassword);
router.post('/reset-password', tokenLimiter, resetPassword);

export default router;
