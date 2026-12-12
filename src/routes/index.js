import express from 'express';

import authRoutes from './authRoutes.js';
import userRoutes from './userRoutes.js';

const router = express.Router();

// API Routes
router.get('/health', (req, res) => {
  res.status(200).json({
    ok: true,
    message: 'API is working',
  });
});

router.use('/auth', authRoutes);
router.use('/users', userRoutes);

export default router;
