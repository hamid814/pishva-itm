import express from 'express';

import authRoutes from './authRoutes.js';
import userRoutes from './userRoutes.js';
import { protect, requirePasswordChanged, authorize } from '../middlewares/authMiddleware.js';
import { permissions as p } from '../rbac.js';
import { checkContractNumber, listContracts, updateContract } from '../controllers/contractController.js';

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
router.get('/contracts', protect, requirePasswordChanged, authorize(p.readUsers), listContracts);
router.get('/contracts/:number/availability', protect, requirePasswordChanged,
  authorize(p.createUsers, p.createContractors), checkContractNumber);
router.put('/contracts/:number', protect, requirePasswordChanged,
  authorize(p.updateUsers, p.updateContractors), updateContract);

export default router;
