import express from 'express';

import authRoutes from './authRoutes.js';

const router = express.Router();

// API Routes
router.get('/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'API is working',
  });
});

router.use('/auth', authRoutes);

export default router;
