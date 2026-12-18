import mongoose from 'mongoose';
import moment from 'moment-jalaali';
import BankAccount from '../models/BankAccount.js';
import { canReadCompanyAccounts } from '../rbac.js';
import { normalizeDigits } from '../utils/normalize.js';
import Payment from '../models/Payment.js';
import SystemSettings from '../models/SystemSettings.js';
import { isId, tehranToday, parseDate, visitDate } from '../utils/subscriptionFields.js';
import { formatJalaliDate } from '../utils/date.js';
import { available, returnRows } from '../utils/paymentAllocation.js';
import { finish } from './allocationController.js';

export function chequeAccess(req, res, next) {
  if (!req.actorRoles.some(r => r.isActive && ['accountant', 'superuser', 'admin'].includes(r.code))) {
    return res.status(403).json({ message: 'اجازه مدیریت چک ندارید.' });
  }
  next();
}

const filter = { method: 'cheque', status: 'approved' };
export async function listCheques(req, res) {
  const { chequeDays } = await SystemSettings.preferencesForUse();
  const today = tehranToday();
  const until = formatJalaliDate(moment(parseDate(today)).add(chequeDays, 'days').toDate());
  const payments = await Payment.find(filter).select('bill contractor cheques destination operation amount allocations __v')
    .populate('contractor', 'name').populate('bill', 'number').populate('cheques.resolvedBy', 'name').lean();
  const cheques = payments.flatMap(p => p.cheques.map(c => ({
    ...c, status: c.status ?? 'received', payment: p._id, version: p.__v, contractor: p.contractor?.name,
    bill: p.bill?.number, bank: p.destination.bank, credit: available(p),
    busy: !!p.operation, resume: c._id.equals(p.operation?.chequeId),
  }))).sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  const canSelectAccount = canReadCompanyAccounts(req);
  const accounts = canSelectAccount ? await BankAccount.find({ isActive: true }).select('title bank accountNumber').sort({ title: 1 }).lean() : [];
  res.set('Cache-Control', 'no-store').json({ accounts, canSelectAccount, today, until, chequeDays, cheques });
}

export async function resolveCheque(req, res) {
  const { id, chequeId } = req.params;
  const { action, version, reason } = req.body ?? {};
  if (action === 'clear' && !canReadCompanyAccounts(req)) {
    return res.status(403).json({ message: 'اجازه انتخاب حساب شرکت را ندارید.' });
  }
  if (!isId(id) || !isId(chequeId) || !['clear', 'return', 'resume'].includes(action) ||
      !Number.isSafeInteger(version) || (action === 'return' &&
        (typeof reason !== 'string' || !reason.trim() || reason.length > 1000))) {
    return res.status(400).json({ message: 'اطلاعات چک یا دلیل برگشت معتبر نیست.' });
  }
  const conflict = () => res.status(409).json({ message: 'وضعیت چک تغییر کرده است. فهرست را به‌روز کنید.' });
  const match = { ...filter, _id: id, __v: version };
  const payment = await Payment.findOne(match).lean();
  if (!payment) return conflict();
  if (action === 'resume') return payment.operation?.chequeId?.equals(chequeId) ? finish(payment, res) : conflict();
  const cheque = payment.cheques.find(c => c._id.equals(chequeId));
  if (!cheque || payment.operation || (cheque.status && cheque.status !== 'received')) return conflict();
  const by = req.user._id, at = new Date();
  match.operation = null;
  if (action === 'clear') {
    const { account, clearedOn } = req.body;
    if (!isId(account)) return res.status(400).json({ message: 'حساب وصول را انتخاب کنید.' });
    if (!visitDate(clearedOn) || normalizeDigits(clearedOn) < payment.receivedOn) {
      return res.status(400).json({ message: 'تاریخ وصول باید از روز دریافت چک تا امروز باشد.' });
    }
    const destination = await BankAccount.findOne({ _id: account, isActive: true }).lean();
    if (!destination) return res.status(400).json({ message: 'حساب وصول فعال نیست.' });
    const { bank, title, accountNumber } = destination;
    const clearance = { account, bank, title, accountNumber, date: normalizeDigits(clearedOn) };
    const saved = await Payment.updateOne({ ...match, 'cheques._id': cheque._id }, {
      $set: { 'cheques.$.status': 'cleared', 'cheques.$.clearance': clearance, 'cheques.$.resolvedBy': by, 'cheques.$.resolvedAt': at },
      $inc: { __v: 1 },
    }, { runValidators: true });
    if (!saved.matchedCount) return conflict();
    return res.json({ ok: true });
  }
  const operation = { _id: new mongoose.Types.ObjectId(), rows: returnRows(payment, cheque),
    mode: 'return', reverse: true, by, at, reason: reason.trim(), chequeId: cheque._id };
  const locked = await Payment.findOneAndUpdate(match, { $set: { operation }, $inc: { __v: 1 } },
    { returnDocument: 'after', runValidators: true }).lean();
  if (!locked) return conflict();
  return finish(locked, res);
}
