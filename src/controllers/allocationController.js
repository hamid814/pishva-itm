import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import Bill from '../models/Bill.js';
import Payment from '../models/Payment.js';
import { isId } from '../utils/subscriptionFields.js';
import { available, billChanges, planAllocation, subtractRows } from '../utils/paymentAllocation.js';

export function openBills(contractor) {
  return Bill.find({ contractor, status: { $in: ['issued', 'partial'] }, $expr: { $gt: ['$total', '$paid'] } })
    .sort({ issuedOn: 1, createdAt: 1, _id: 1 })
    .select('number contractor status issuedOn total paid __v lines.serviceTitle lines.total lines.paid lines._id').lean();
}

const conflict = res => res.status(409).json({ message: 'وضعیت تغییر کرده است. سوابق و مانده‌ها را دوباره بررسی کنید.' });

export async function finish(payment, res) {
  const op = payment.operation;
  const applied = [];
  for (const id of new Set(op.rows.map(r => String(r.bill)))) {
    const rows = op.rows.filter(r => String(r.bill) === id);
    const filter = { _id: id, contractor: payment.contractor, __v: rows[0].version,
      status: { $in: ['issued', 'partial', 'paid'] }, paymentOperations: { $ne: op._id } };
    // A cheque return holds this payment locked. Re-read unrelated changes on retry.
    if (op.chequeId) delete filter.__v;
    const bill = await Bill.findOne(filter).lean();
    if (bill) filter.__v = bill.__v;
    const result = bill && await Bill.updateOne(filter, billChanges(bill, rows, op.reverse, op._id));
    if (result?.matchedCount || await Bill.exists({ _id: id, paymentOperations: op._id })) applied.push(...rows);
  }
  const changes = {};
  if (op.chequeId) {
    if (applied.length !== op.rows.length) return res.status(409).json({
      message: 'قبض تغییر کرد. از فهرست چک‌ها عملیات ناتمام را ادامه دهید.',
    });
    const index = payment.cheques.findIndex(c => String(c._id) === String(op.chequeId));
    const cheque = payment.cheques[index];
    const resolution = { status: 'returned', resolvedBy: op.by, resolvedAt: op.at, reason: op.reason };
    Object.assign(cheque, resolution);
    for (const [key, value] of Object.entries(resolution)) changes['cheques.' + index + '.' + key] = value;
  }
  const allocations = op.reverse
    ? subtractRows(payment.allocations, applied)
    : [...(payment.allocations ?? []), ...applied];
  const saved = await Payment.updateOne({ _id: payment._id, 'operation._id': op._id }, {
    $set: { allocations, ...changes }, $unset: { operation: 1 }, $inc: { __v: 1 },
    $push: { allocationHistory: { ...op, rows: applied } },
  });
  if (!saved.matchedCount) return conflict(res);
  res.json({ partial: applied.length !== op.rows.length, rows: applied,
    remaining: available({ ...payment, allocations }) });
}

export async function allocatePayment(req, res) {
  const { paymentId } = req.params;
  if (!isId(paymentId)) return conflict(res);
  const payment = await Payment.findOne({ _id: paymentId, bill: req.bill._id,
    contractor: req.bill.contractor, status: 'approved' }).lean();
  if (!payment) return conflict(res);
  const { mode, rows, token, action } = req.body ?? {};
  const superuser = req.actorRoles?.some(r => r.isActive && r.code === 'superuser');
  if (payment.operation?.mode === 'reverse' && !superuser) {
    return res.status(403).json({ message: 'ادامه برگشت تخصیص فقط برای سوپریوزر مجاز است.' });
  }
  if (payment.operation) return action === 'resume' ? finish(payment, res) : conflict(res);
  if (!['preview', 'apply'].includes(action)) return conflict(res);
  const reverse = mode === 'reverse';
  let plan;
  if (reverse) {
    if (!superuser) {
      return res.status(403).json({ message: 'برگشت تخصیص فقط برای سوپریوزر مجاز است.' });
    }
    if (!payment.allocations?.length) return conflict(res);
    const bills = await Bill.find({ _id: { $in: payment.allocations.map(r => r.bill) },
      contractor: payment.contractor }).select('__v').lean();
    plan = { rows: payment.allocations.map(r => ({ ...r,
      version: bills.find(b => b._id.equals(r.bill))?.__v })), remaining: available({ ...payment, allocations: [] }) };
    if (plan.rows.some(r => r.version == null)) return conflict(res);
  } else {
    try { plan = planAllocation(payment, await openBills(payment.contractor), mode, rows); }
    catch (err) {
      if (err instanceof RangeError) return res.status(400).json({ message: err.message });
      throw err;
    }
  }
  const hash = createHash('sha256').update(JSON.stringify([paymentId, payment.__v, mode, plan])).digest('hex');
  if (action === 'preview') return res.json({ ...plan, token: hash });
  if (hash !== token) return conflict(res);
  const operation = { _id: new mongoose.Types.ObjectId(), rows: plan.rows, mode, reverse, by: req.user._id, at: new Date() };
  const locked = await Payment.findOneAndUpdate({ _id: paymentId, __v: payment.__v, status: 'approved', operation: null },
    { $set: { operation }, $inc: { __v: 1 } }, { returnDocument: 'after', runValidators: true }).lean();
  if (!locked) return conflict(res);
  return finish(locked, res);
}
