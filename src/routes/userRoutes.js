import express from 'express';
import {
  createUser,
  getUsers,
  updateUser,
} from '../controllers/userController.js';
import { protect, requirePasswordChanged, authorize } from '../middlewares/authMiddleware.js';

const router = express.Router();

router.use(protect, requirePasswordChanged, authorize('admin', 'superuser'));
router.get('/', getUsers);
router.post('/', createUser);
router.put('/:id', updateUser);

export default router;
