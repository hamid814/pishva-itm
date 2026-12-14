import express from 'express';
import {
  createUser,
  getUsers,
  updateUser,
} from '../controllers/userController.js';
import { protect, authorize } from '../middlewares/authMiddleware.js';

const router = express.Router();

router.get('/', protect, authorize('admin', 'superuser'), getUsers);
router.post('/', protect, authorize('admin', 'superuser'), createUser);
router.put('/:id', protect, authorize('admin', 'superuser'), updateUser);

export default router;
