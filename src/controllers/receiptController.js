import Payment from '../models/Payment.js';
import { canReadCompanyAccounts } from '../rbac.js';
import Bill from '../models/Bill.js';
import BankAccount from '../models/BankAccount.js';
import SystemSettings from '../models/SystemSettings.js';
import { isId } from '../utils/subscriptionFields.js';

const has = (req, ...codes) => req.actorRoles.some(r => r.isActive && codes.includes(r.code));
const deny = res => res.status(403).json({ message: 'اجازه دسترسی به رسید را ندارید.' });
export const contractorOnly = (req, res, next) => has(req, 'contractor') ? next() : deny(res);
export const reviewerOnly = (req, res, next) => has(req, 'accountant', 'superuser') ? next() : deny(res);

export async function ownBill(req, res, next) {
  const id = req.params.id;
  const bill = isId(id) && await Bill.findOne({ _id: id, contractor: req.user._id,
    status: { $in: ['issued', 'partial'] } }).select('contractor total paid status __v').lean();
  if (!bill) return res.status(404).json({ message: 'قبض قابل پرداخت پیدا نشد.' });
  req.bill = bill;
  req.contractorReceipt = true;
  next();
}

const fields = 'bill amount tracking method receivedOn status destination review.reason createdAt';
const visibleBills = ['issued', 'partial', 'paid', 'cancelled'];

export async function myBillDetails(req, res) {
  const bill = isId(req.params.id) && await Bill.findOne({
    _id: req.params.id, contractor: req.user._id, status: { $in: visibleBills },
  }).select('number contractor issuedOn dueOn issuance status settlementNumber subtotal tax total paid previousBalance cancellation.at ' +
    'lines._id lines.serviceTitle lines.contracts lines.quantity lines.unit lines.rate lines.amount lines.tax lines.deduction ' +
    'lines.discount lines.charge.start lines.charge.end lines.charge.days lines.charge.calculationMethod lines.charge.tariffTitle lines.charge.area ' +
    'lines.deductedTax lines.total lines.paid lines.water.start lines.water.end lines.water.days lines.water.isEstimated')
    .populate('contractor', 'name').populate('lines.contracts', 'contractNumber').lean();
  if (!bill) return res.status(404).json({ message: 'قبض پیدا نشد.' });
  const settings = await SystemSettings.findById('system').select('company').lean();
  res.set('Cache-Control', 'no-store').json({ bill, company: settings?.company });
}

export async function myReceipts(req, res) {
  const canSelectAccount = canReadCompanyAccounts(req);
  const contractor = req.user._id;
  const [bills, accounts, receipts] = await Promise.all([
    Bill.find({ contractor, status: { $in: visibleBills } })
      .select('number issuedOn dueOn total paid status lines.serviceTitle').sort({ issuedOn: -1, _id: -1 }).lean(),
    canSelectAccount ? BankAccount.find({ isActive: true }).select('title bank accountNumber iban').lean() : [],
    Payment.find({ contractor }).select(fields + ' submittedByContractor allocations.bill allocations.amount')
      .sort({ createdAt: -1 }).populate('bill', 'number').lean(),
  ]);
  res.set('Cache-Control', 'no-store').json({ bills, accounts, receipts, canSelectAccount });
}

export async function inbox(req, res) {
  const receipts = await Payment.find({ submittedByContractor: true, status: 'review',
    contractor: { $ne: req.user._id } }).select(fields + ' contractor requiresManager')
    .populate('contractor', 'name').populate('bill', 'number total paid').sort({ createdAt: 1 }).lean();
  res.set('Cache-Control', 'no-store').json({ receipts });
}

export async function photo(req, res) {
  const filter = { _id: req.params.id, submittedByContractor: true };
  if (!has(req, 'accountant', 'superuser', 'admin')) {
    if (!has(req, 'contractor')) return deny(res);
    filter.contractor = req.user._id;
  }
  const row = isId(filter._id) && await Payment.findOne(filter).select('receiptPhoto');
  if (!row?.receiptPhoto) return res.sendStatus(404);
  res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' })
    .type('image/jpeg').send(row.receiptPhoto);
}

export async function reviewReceipt(req, res) {
  const { action, reason } = req.body ?? {};
  const reject = action === 'reject';
  if (!isId(req.params.id) || (!reject && action !== 'accept') ||
      (reject && (typeof reason !== 'string' || !reason.trim() || reason.length > 1000))) {
    return res.status(400).json({ message: 'عملیات یا دلیل رد رسید معتبر نیست.' });
  }
  const filter = { _id: req.params.id, submittedByContractor: true, status: 'review',
    contractor: { $ne: req.user._id } };
  const conflict = () => res.status(409).json({ message: 'رسید موجود نیست یا قبلاً بررسی شده است.' });
  const row = await Payment.findOne(filter).select('requiresManager').lean();
  if (!row) return conflict();
  const status = reject ? 'rejected' : row.requiresManager ? 'pending' : 'approved';
  const audit = { by: req.user._id, at: new Date() };
  const changes = { status, review: reject ? { ...audit, reason: reason.trim() } : audit };
  if (status === 'approved') changes.approval = audit;
  const result = await Payment.updateOne(filter, { $set: changes, $inc: { __v: 1 } });
  if (!result.matchedCount) return conflict();
  res.json({ status });
}
