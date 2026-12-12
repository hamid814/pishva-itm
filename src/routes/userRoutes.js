import express from 'express';
import { createUser, getUsers } from '../controllers/userController.js';
import { protect, authorize } from '../middlewares/authMiddleware.js';

const router = express.Router();

router.get('/', protect, authorize('admin', 'superuser'), getUsers);
router.post('/', protect, authorize('admin', 'superuser'), createUser);

export default router;
