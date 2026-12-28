import { openBills } from './allocationController.js';
import { available } from '../utils/paymentAllocation.js';
import Payment from '../models/Payment.js';
import { canReadCompanyAccounts } from '../rbac.js';
import User from '../models/User.js';
import BankAccount from '../models/BankAccount.js';
import Bill from '../models/Bill.js';
import Contract, { parseContractNumber } from '../models/Contract.js';
import SystemSettings from '../models/SystemSettings.js';
import { normalizeDigits } from '../utils/normalize.js';
import { isId } from '../utils/subscriptionFields.js';

const fail = (res, message, status = 400) => res.status(status).json({ message });
const role = (req, ...codes) => req.actorRoles.some(r => r.isActive && codes.includes(r.code));
const manager = req => role(req, 'admin', 'superuser');
const amountOf = v => ['string', 'number'].includes(typeof v) && /^\d+$/.test(normalizeDigits(v).trim())
  ? Number(normalizeDigits(v)) : null;
const text = v => typeof v === 'string' ? v.trim() : '';

export async function listPayments(req, res) {
  if (!manager(req) && !role(req, 'accountant')) return fail(res, 'دسترسی مالی ندارید.', 403);
  const { status, method, q = '', page = '1' } = req.query;
  if (typeof q !== 'string' || q.length > 100 || typeof page !== 'string' || !/^[1-9]\d{0,6}$/.test(page))
    return fail(res, 'پارامتر جستجو معتبر نیست.');
  const filter = {};
  for (const [key, value] of Object.entries({ status, method })) {
    if (!value) continue;
    if (!Payment.schema.path(key).enumValues.includes(value)) return fail(res, 'فیلتر معتبر نیست.');
    filter[key] = value;
  }
  if (q.trim()) {
    const pattern = value => new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const term = pattern(normalizeDigits(q.trim()));
    const tracking = new RegExp(term.source.replace(/\d/g, digit =>
      `[${digit}${'۰۱۲۳۴۵۶۷۸۹'[digit]}${'٠١٢٣٤٥٦٧٨٩'[digit]}]`), 'i');
    const contractNumber = parseContractNumber(q);
    const [contractors, contract] = await Promise.all([
      User.find({ name: pattern(q.trim()) }).distinct('_id'),
      contractNumber ? Contract.findOne({ contractNumber }).select('_id').lean() : null,
    ]);
    const billMatches = [{ number: term }];
    if (contract) billMatches.push({ 'lines.contracts': contract._id });
    const bills = await Bill.find({ $or: billMatches }).distinct('_id');
    filter.$or = [{ tracking }, { contractor: { $in: contractors } }, { bill: { $in: bills } }];
  }
  const size = 20;
  const [payments, total] = await Promise.all([
    Payment.find(filter).select('bill contractor amount method tracking status receivedOn submittedByContractor')
      .sort({ _id: -1 }).skip((Number(page) - 1) * size).limit(size)
      .populate('contractor', 'name').populate('bill', 'number').lean(),
    Payment.countDocuments(filter),
  ]);
  res.set('Cache-Control', 'no-store').json({ payments, total, pages: Math.ceil(total / size) });
}

export async function paymentAccess(req, res, next) {
  if (!manager(req) && !role(req, 'accountant')) return fail(res, 'دسترسی مالی ندارید.', 403);
  if (!isId(req.params.id)) return fail(res, 'شناسه قبض معتبر نیست.');
  req.bill = await Bill.findById(req.params.id).select('contractor total paid status __v').lean();
  if (!req.bill || req.bill.status === 'draft') return fail(res, 'قبض پیدا نشد.', 404);
  next();
}

export async function paymentOptions(req, res) {
  const canSelectAccount = canReadCompanyAccounts(req);
  const [accounts, payments, bills, credits, incoming] = await Promise.all([
    canSelectAccount ? BankAccount.find({ isActive: true }).select('title bank accountNumber').sort({ title: 1 }).lean() : [],
    Payment.find({ bill: req.bill._id }).sort({ createdAt: -1 }).populate('createdBy approval.by cancellation.by', 'name').lean(),
    openBills(req.bill.contractor),
    Payment.find({ contractor: req.bill.contractor, status: 'approved', operation: null }).select('amount allocations cheques').lean(),
    Payment.find({ contractor: req.bill.contractor, bill: { $ne: req.bill._id }, status: 'approved',
      'allocations.bill': req.bill._id }).select('tracking bill allocations').populate('bill', 'number').lean(),
  ]);
  const transfers = incoming.map(p => ({ tracking: p.tracking, source: p.bill?.number,
    rows: p.allocations.filter(row => row.bill.equals(req.bill._id)) }));
  res.set('Cache-Control', 'no-store').json({ accounts, bills, transfers, credit: credits.reduce((sum, p) => sum + available(p), 0),
    payments: payments.map(p => ({ ...p, available: p.status === 'approved' && !p.operation ? available(p) : 0 })), canApprove: manager(req),
    canSelectAccount, canCancel: role(req, 'superuser') });
}

export async function createPayment(req, res) {
  if (!canReadCompanyAccounts(req)) return fail(res, 'اجازه انتخاب حساب شرکت را ندارید.', 403);
  const input = req.body ?? {};
  const bill = req.bill;
  if (!isId(input.account) || !Array.isArray(input.cheques ?? []) ||
      !/^[a-f0-9-]{36}$/i.test(text(input.requestId))) return fail(res, 'اطلاعات پرداخت معتبر نیست.');
  const key = { createdBy: req.user._id, requestId: input.requestId };
  if (await Payment.exists(key)) return fail(res, 'این درخواست قبلاً ثبت شده است. سوابق را بررسی کنید.', 409);
  if (!['issued', 'partial'].includes(bill.status) || bill.total <= bill.paid) {
    return fail(res, 'قبض مانده قابل پرداخت ندارد.', 409);
  }
  const [account, settings, previous] = await Promise.all([
    BankAccount.findOne({ _id: input.account, isActive: true }).lean(),
    SystemSettings.preferencesForUse(),
    Payment.find({ bill: bill._id, status: { $nin: ['cancelled', 'rejected'] } }).select('amount allocations cheques').lean(),
  ]);
  if (!account) return fail(res, 'حساب مقصد فعال نیست.');
  const amount = amountOf(input.amount);
  const remaining = bill.total - bill.paid - previous.reduce((sum, p) => sum + available(p), 0);
  if (Number.isSafeInteger(amount) && amount > Math.max(0, remaining) && input.confirmExcess !== true) {
    return res.status(409).json({ excess: true, message: 'با احتساب پرداخت‌های قبلی و در انتظار، مبلغ از مانده این قبض بیشتر است.' });
  }
  const receipt = req.contractorReceipt === true;
  if (receipt && (!req.readingPhoto || !['pos', 'transfer', 'gateway'].includes(input.method))) {
    return fail(res, 'تصویر فیش و روش پرداخت بانکی معتبر لازم است.');
  }
  const requiresManager = settings.managerApproval && (receipt || !manager(req));
  try {
    const payment = await Payment.create({
      ...key, contractor: bill.contractor, bill: bill._id, amount, account: account._id,
      destination: { bank: account.bank, title: account.title, accountNumber: account.accountNumber },
      method: text(input.method), tracking: text(input.tracking), receivedOn: text(input.receivedOn),
      cheques: (input.cheques ?? []).map(c => ({
        number: text(c?.number), amount: amountOf(c?.amount), dueOn: text(c?.dueOn),
      })),
      submittedByContractor: receipt, receiptPhoto: receipt ? req.readingPhoto : undefined,
      requiresManager, status: receipt ? 'review' : requiresManager ? 'pending' : 'approved',
      approval: receipt || requiresManager ? undefined : { by: req.user._id, at: new Date() },
    });
    // Invalidate a concurrent cancellation that loaded the bill before this receipt existed.
    const current = await Bill.updateOne({ _id: bill._id, status: { $in: ['issued', 'partial'] },
      __v: bill.__v, total: bill.total, paid: bill.paid }, { $inc: { __v: 1 } }, { timestamps: false });
    if (!current.matchedCount) {
      const cancelled = await Payment.updateOne({ _id: payment._id, status: { $ne: 'cancelled' }, operation: null, 'allocations.0': { $exists: false } }, {
        $set: { status: 'cancelled', cancellation: { at: new Date(), reason: 'تغییر هم‌زمان قبض هنگام ثبت' } },
      });
      if (!cancelled.matchedCount) return fail(res, 'وضعیت پرداخت تغییر کرد. سوابق را بررسی کنید.', 409);
      return fail(res, 'قبض تغییر کرده است. پرداخت باطل شد. فرم را دوباره باز کنید.', 409);
    }
    res.status(201).json({ id: payment.id, status: payment.status });
  } catch (error) {
    if (error.code === 11000) return fail(res, 'این درخواست قبلاً ثبت شده است.', 409);
    if (error.name === 'ValidationError') return fail(res, error.errors.cheques?.message ??
      'مبلغ، تاریخ دریافت، شماره پیگیری و اطلاعات چک را بررسی کنید.');
    throw error;
  }
}

export async function reviewPayment(req, res) {
  const { action, reason } = req.body ?? {};
  if (!isId(req.params.paymentId) || !['approve', 'cancel'].includes(action)) return fail(res, 'درخواست نامعتبر است.');
  const cancel = action === 'cancel';
  if (cancel ? !role(req, 'superuser') : !manager(req)) return fail(res, 'دسترسی مجاز نیست.', 403);
  if (cancel && !text(reason)) return fail(res, 'دلیل ابطال الزامی است.');
  const filter = { _id: req.params.paymentId, bill: req.bill._id, operation: null,
    'allocations.0': { $exists: false } };
  const audit = { by: req.user._id, at: new Date() };
  if (!cancel && !['issued', 'partial', 'paid'].includes(req.bill.status)) return fail(res, 'قبض قابل پرداخت نیست.', 409);
  const result = await Payment.updateOne({ ...filter, status: cancel ? { $in: ['approved', 'pending'] } : 'pending' },
    { $set: cancel ? { status: 'cancelled', cancellation: { ...audit, reason: text(reason) } } :
      { status: 'approved', approval: audit }, $inc: { __v: 1 } });
  if (!result.matchedCount) return fail(res, 'وضعیت پرداخت تغییر کرده است.', 409);
  res.json({ ok: true });
}
