import express from 'express';
import { permissions as p } from '../rbac.js';
import {
  createUser,
  createAdditionalContract,
  getUsers,
  updateUser,
} from '../controllers/userController.js';
import { protect, requirePasswordChanged, authorize } from '../middlewares/authMiddleware.js';

const router = express.Router();

router.use(protect, requirePasswordChanged);
router.get('/', authorize(p.readUsers), getUsers);
router.post('/', authorize(p.createUsers, p.createContractors), createUser);
router.post('/:id/contracts', authorize(p.createUsers, p.createContractors), createAdditionalContract);
router.put('/:id', authorize(p.updateUsers, p.updateContractors), updateUser);

export default router;
