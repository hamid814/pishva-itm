import express from 'express';
import { login, logout, getMe, getMyProfile, changePassword } from '../controllers/authController.js';
import { protect, requirePasswordChanged } from '../middlewares/authMiddleware.js';

const router = express.Router();

router.post('/login', login);
router.post('/logout', logout);
router.get('/me', protect, getMe);
router.get('/profile', protect, requirePasswordChanged, getMyProfile);
router.post('/change-password', protect, changePassword);

export default router;
