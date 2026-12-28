import { financial, coverage } from '../controllers/chargeReports.js';
import { chargeOptions, preview, createBatch, listBatches, batchDetails, validateBatch, issueBatch, deleteBatch }
  from '../controllers/billBatchController.js';
import { taxWorkspace } from '../controllers/taxWorkspace.js';
import taxDocuments from './taxDocuments.js';
import { keyTools } from '../services/moadian/keyTools.js';
import { taxProfile } from '../controllers/taxProfileController.js';
import { getSettings, saveSettings, saveChargeSettings, saveCompany, superuserOnly } from '../controllers/systemSettingsController.js';
import { listAccounts, listCompanyAccounts, saveAccount } from '../controllers/bankAccountController.js';
import { paymentAccess, paymentOptions, createPayment, reviewPayment, listPayments } from '../controllers/paymentController.js';
import { allocatePayment } from '../controllers/allocationController.js';
import { contractorOnly, reviewerOnly, ownBill, myReceipts, myBillDetails, inbox, photo, reviewReceipt } from '../controllers/receiptController.js';
import { myContractorFile } from '../controllers/contractorFile.js';
import { chequeAccess, listCheques, resolveCheque } from '../controllers/chequeController.js';
import { consumptionReport } from '../controllers/consumptionReportController.js';
import { readingReport } from '../controllers/readingReportController.js';
import { financialReport } from '../controllers/financialReportController.js';
import { waterOverview } from '../controllers/waterReportController.js';
import express from 'express';

import authRoutes from './authRoutes.js';
import userRoutes from './userRoutes.js';
import { listRoles, saveRole } from '../controllers/roleController.js';
import { protect, requirePasswordChanged, authorize } from '../middlewares/authMiddleware.js';
import { permissions as p } from '../rbac.js';
import { createReading, listReadings, getReadingPhoto, reviseReading } from '../controllers/waterReadingController.js';
import { readingPhoto } from '../middlewares/readingPhoto.js';
import { listAnomalies, reviewAnomaly } from '../controllers/waterAnomalyController.js';
import { listChargeTariffs, changeChargeTariff } from '../controllers/chargeTariffController.js';
import { listTariffs, createTariff, previewTariff } from '../controllers/waterTariffController.js';
import { billingOptions, previewBill, issueBill } from '../controllers/waterBillController.js';
import { listBills, billDetails, cancelBill, changeDraft } from '../controllers/billController.js';
import { getRules, saveRules, previewSmart, issueSmart } from '../controllers/smartBillController.js';
import { listStreets, saveStreet, streetAccess } from '../controllers/streetController.js';
import { ownershipHistory, checkContractNumber, listContracts, updateContract, transferContract, deleteContract } from '../controllers/contractController.js';
import {
  addEvents, addConnection, getSubscription, listSubscriptions, saveSubscription, deleteSubscription,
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
router.get('/roles', protect, requirePasswordChanged, superuserOnly, listRoles);
router.post('/roles', protect, requirePasswordChanged, superuserOnly, saveRole);
router.put('/roles/:id', protect, requirePasswordChanged, superuserOnly, saveRole);
router.get('/bank-accounts/company', protect, requirePasswordChanged, authorize(p.readCompanyAccounts), listCompanyAccounts);
router.get('/bank-accounts', protect, requirePasswordChanged, superuserOnly, listAccounts);
router.post('/bank-accounts', protect, requirePasswordChanged, superuserOnly, saveAccount);
router.put('/bank-accounts/:id', protect, requirePasswordChanged, superuserOnly, saveAccount);
router.get('/tax-workspace', protect, requirePasswordChanged, authorize(p.taxRead), taxWorkspace);
router.use('/tax-documents/:companyId', protect, requirePasswordChanged, authorize(p.taxRead), taxDocuments);
router.post('/system-settings/tax/keys', protect, requirePasswordChanged, superuserOnly, keyTools);
router.route('/system-settings/tax')
  .all(protect, requirePasswordChanged, superuserOnly)
  .get(taxProfile).put(taxProfile).post(taxProfile);
router.get('/system-settings', protect, requirePasswordChanged, superuserOnly, getSettings);
router.put('/system-settings', protect, requirePasswordChanged, superuserOnly, saveSettings);
router.put('/system-settings/charge', protect, requirePasswordChanged, superuserOnly, saveChargeSettings);
router.put('/system-settings/company', protect, requirePasswordChanged, superuserOnly, saveCompany);
router.get('/bills', protect, requirePasswordChanged, authorize(p.readBills), listBills);
router.get('/water/smart-bills/rules', protect, requirePasswordChanged, authorize(p.autoCreateBills), getRules);
router.put('/water/smart-bills/rules', protect, requirePasswordChanged, superuserOnly, saveRules);
router.post('/water/smart-bills/preview', protect, requirePasswordChanged, authorize(p.autoCreateBills), previewSmart);
router.post('/water/smart-bills/issue', protect, requirePasswordChanged, authorize(p.autoCreateBills), issueSmart);
const receiptGuards = [protect, requirePasswordChanged];
router.get('/contractors/me/file', protect, requirePasswordChanged, contractorOnly, myContractorFile);
router.get('/receipts/mine', ...receiptGuards, contractorOnly, myReceipts);
router.get('/receipts/bills/:id', ...receiptGuards, contractorOnly, myBillDetails);
router.post('/receipts/bills/:id', ...receiptGuards, contractorOnly, ownBill, readingPhoto, createPayment);
router.get('/receipts/inbox', ...receiptGuards, reviewerOnly, inbox);
router.post('/receipts/:id/review', ...receiptGuards, reviewerOnly, reviewReceipt);
router.get('/receipts/:id/photo', ...receiptGuards, photo);
router.get('/cheques', protect, requirePasswordChanged, chequeAccess, listCheques);
router.post('/cheques/:id/:chequeId', protect, requirePasswordChanged, chequeAccess, resolveCheque);
const paymentGuards = [protect, requirePasswordChanged, authorize(p.readBills), paymentAccess];
router.get('/payments', protect, requirePasswordChanged, authorize(p.readBills), listPayments);
router.get('/bills/:id/payments', ...paymentGuards, paymentOptions);
router.post('/bills/:id/payments', ...paymentGuards, createPayment);
router.post('/bills/:id/payments/:paymentId/allocate', ...paymentGuards, allocatePayment);
router.post('/bills/:id/payments/:paymentId', ...paymentGuards, reviewPayment);
const chargeGuards = [protect, requirePasswordChanged, authorize(p.readBills),
  authorize(p.createBills), authorize(p.createChargeBills)];
router.get('/charge/reports/financial', protect, requirePasswordChanged, authorize(p.readBills), financial);
router.get('/charge/reports/coverage', protect, requirePasswordChanged, authorize(p.readBills), coverage);
router.get('/charge/options', ...chargeGuards, chargeOptions);
router.get('/charge/contracts', ...chargeGuards, listContracts);
router.post('/charge/preview', ...chargeGuards, preview);
router.post('/charge/batches', ...chargeGuards, createBatch);
router.get('/bill-batches', protect, requirePasswordChanged, authorize(p.readBills), listBatches);
router.get('/bill-batches/:id', protect, requirePasswordChanged, authorize(p.readBills), batchDetails);
router.post('/bill-batches/:id/validate', ...chargeGuards, validateBatch);
router.post('/bill-batches/:id/issue', ...chargeGuards, issueBatch);
router.post('/bills/:id/issue', ...chargeGuards, issueBatch);
router.delete('/bill-batches/:id', ...chargeGuards, deleteBatch);
router.route('/bills/:id/draft')
  .all(protect, requirePasswordChanged, authorize(p.readBills), authorize(p.createBills))
  .patch(changeDraft).delete(changeDraft);
router.get('/bills/:id', protect, requirePasswordChanged, authorize(p.readBills), billDetails);
router.post('/bills/:id/cancel', protect, requirePasswordChanged, authorize(p.cancelBills), cancelBill);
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
subscriptions.delete('/:id', authorize(p.deleteSubscriptions), deleteSubscription);
router.use('/water/subscriptions', protect, requirePasswordChanged, subscriptions);
router.get('/charge/tariffs', protect, requirePasswordChanged, authorize(p.readChargeTariffs), listChargeTariffs);
const manageTariffs = [protect, requirePasswordChanged, authorize(p.manageChargeTariffs), changeChargeTariff];
router.post('/charge/tariffs', ...manageTariffs);
router.patch('/charge/tariffs/:id', ...manageTariffs);
router.delete('/charge/tariffs/:id', ...manageTariffs);
router.get('/water/tariffs', protect, requirePasswordChanged, authorize(p.readWaterTariffs), listTariffs);
router.post('/water/tariffs', protect, requirePasswordChanged, authorize(p.manageWaterTariffs), createTariff);
router.post('/water/tariffs/preview', protect, requirePasswordChanged, authorize(p.readWaterTariffs), previewTariff);
router.get('/water/reports/consumption', protect, requirePasswordChanged, authorize(p.readAnomalies), consumptionReport);
router.get('/water/reports/readings', protect, requirePasswordChanged, authorize(p.readAnomalies), readingReport);
router.get('/water/reports/financial', protect, requirePasswordChanged, authorize(p.readAnomalies), authorize(p.readBills), financialReport);
router.get('/water/reports', protect, requirePasswordChanged, authorize(p.readAnomalies), waterOverview);
router.get('/water/anomalies', protect, requirePasswordChanged, authorize(p.readAnomalies), listAnomalies);
router.post('/water/anomalies/:id/review', protect, requirePasswordChanged, authorize(p.reviewAnomalies), reviewAnomaly);
router.use('/streets', protect, requirePasswordChanged, streetAccess);
router.get('/streets', listStreets);
router.post('/streets', saveStreet);
router.put('/streets/:id', saveStreet);
router.get('/contracts', protect, requirePasswordChanged, authorize(p.readUsers), listContracts);
router.get('/contracts/:number/ownership', protect, requirePasswordChanged, authorize(p.readUsers), ownershipHistory);
router.post('/contracts/:number/transfer', protect, requirePasswordChanged, authorize(p.transferContracts), transferContract);
router.delete('/contracts/:number', protect, requirePasswordChanged, authorize(p.deleteContracts), deleteContract);
router.get('/contracts/:number/availability', protect, requirePasswordChanged,
  authorize(p.createUsers, p.createContractors), checkContractNumber);
router.put('/contracts/:number', protect, requirePasswordChanged,
  authorize(p.updateUsers, p.updateContractors), updateContract);

export default router;
