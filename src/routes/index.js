import express from 'express';

import authRoutes from './authRoutes.js';
import userRoutes from './userRoutes.js';
import { protect, requirePasswordChanged, authorize } from '../middlewares/authMiddleware.js';
import { permissions as p } from '../rbac.js';
import { createReading, listReadings, getReadingPhoto, reviseReading } from '../controllers/waterReadingController.js';
import { readingPhoto } from '../middlewares/readingPhoto.js';
import { listAnomalies, reviewAnomaly } from '../controllers/waterAnomalyController.js';
import { listTariffs, createTariff, previewTariff } from '../controllers/waterTariffController.js';
import { billingOptions, previewBill, issueBill } from '../controllers/waterBillController.js';
import { listStreets, saveStreet, streetAccess } from '../controllers/streetController.js';
import { checkContractNumber, listContracts, updateContract } from '../controllers/contractController.js';
import {
  addEvents, addConnection, getSubscription, listSubscriptions, saveSubscription,
  getReadingOrder, saveReadingOrder,
} from '../controllers/waterSubscriptionController.js';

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
const subscriptions = express.Router();
subscriptions.get('/', authorize(p.readSubscriptions), listSubscriptions);
subscriptions.get('/reading-order/:street', authorize(p.readSubscriptions), getReadingOrder);
subscriptions.put('/reading-order/:street', authorize(p.updateSubscriptions), saveReadingOrder);
subscriptions.get('/:id', authorize(p.readSubscriptions), getSubscription);
subscriptions.get('/:id/readings', authorize(p.readReadings), listReadings);
subscriptions.get('/:id/bills', authorize(p.readBills), billingOptions);
subscriptions.post('/:id/bills/preview', authorize(p.createBills), previewBill);
subscriptions.post('/:id/bills', authorize(p.createBills), issueBill);
subscriptions.get('/:id/readings/:readingId/photo', authorize(p.readReadings), getReadingPhoto);
subscriptions.post('/:id/readings', authorize(p.createReadings), readingPhoto, createReading);
subscriptions.put('/:id/readings/:readingId', authorize(p.readReadings), reviseReading);
subscriptions.post('/', authorize(p.createSubscriptions), saveSubscription);
subscriptions.post('/:id/events', authorize(p.createWaterEvents), addEvents);
subscriptions.post('/:id/connection-history', authorize(p.updateWaterConnection), addConnection);
subscriptions.put('/:id', authorize(p.updateSubscriptions), saveSubscription);
router.use('/water/subscriptions', protect, requirePasswordChanged, subscriptions);
router.get('/water/tariffs', protect, requirePasswordChanged, authorize(p.readWaterTariffs), listTariffs);
router.post('/water/tariffs', protect, requirePasswordChanged, authorize(p.manageWaterTariffs), createTariff);
router.post('/water/tariffs/preview', protect, requirePasswordChanged, authorize(p.readWaterTariffs), previewTariff);
router.get('/water/anomalies', protect, requirePasswordChanged, authorize(p.readAnomalies), listAnomalies);
router.post('/water/anomalies/:id/review', protect, requirePasswordChanged, authorize(p.reviewAnomalies), reviewAnomaly);
router.use('/streets', protect, requirePasswordChanged, streetAccess);
router.get('/streets', listStreets);
router.post('/streets', saveStreet);
router.put('/streets/:id', saveStreet);
router.get('/contracts', protect, requirePasswordChanged, authorize(p.readUsers), listContracts);
router.get('/contracts/:number/availability', protect, requirePasswordChanged,
  authorize(p.createUsers, p.createContractors), checkContractNumber);
router.put('/contracts/:number', protect, requirePasswordChanged,
  authorize(p.updateUsers, p.updateContractors), updateContract);

export default router;
