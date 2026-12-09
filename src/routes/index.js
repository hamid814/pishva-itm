import express from 'express';

const router = express.Router();

// API Routes
router.get('/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'API is working',
  });
});

export default router;
