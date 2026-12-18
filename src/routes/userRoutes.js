import express from 'express';
import { contractorFile } from '../controllers/contractorFile.js';
import { permissions as p } from '../rbac.js';
import {
  createUser,
  createAdditionalContract,
  getUsers,
  updateUser,
  resetPassword,
} from '../controllers/userController.js';
import { protect, requirePasswordChanged, authorize } from '../middlewares/authMiddleware.js';

const router = express.Router();

router.use(protect, requirePasswordChanged);
router.get('/', authorize(p.readUsers), getUsers);
router.get('/:id/file', authorize(p.readUsers), contractorFile);
router.post('/:id/reset-password', authorize(p.readUsers), resetPassword);
router.post('/', authorize(p.createUsers, p.createContractors), createUser);
router.post('/:id/contracts', authorize(p.createUsers, p.createContractors), createAdditionalContract);
router.put('/:id', authorize(p.updateUsers, p.updateContractors), updateUser);

export default router;
