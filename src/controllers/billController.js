import { TaxInvoice } from '../models/TaxDocuments.js';
import { hasPermission, permissions } from '../rbac.js';
import { syncBatch } from './billBatchController.js';
import Payment from '../models/Payment.js';
import Bill from '../models/Bill.js';
import SystemSettings from '../models/SystemSettings.js';
import Contract from '../models/Contract.js';
import User from '../models/User.js';
import WaterReading from '../models/WaterReading.js';
import WaterSubscription from '../models/WaterSubscription.js';
import { isId, tehranToday } from '../utils/subscriptionFields.js';
import { normalizeDigits } from '../utils/normalize.js';

const missing = res => res.status(404).json({ message: 'قبض پیدا نشد.' });
const active = ['issued', 'partial', 'paid'];
const limit = 15;

export async function changeDraft(req, res) {
  const { __v, dueOn, discounts, ...extra } = req.body ?? {};
  const remove = req.method === 'DELETE';
  const invalid = () => res.status(400).json({ message: 'نسخه، سررسید یا تخفیف ردیف‌ها معتبر نیست.' });
  if (!isId(req.params.id) || !Number.isSafeInteger(__v) || Object.keys(extra).length ||
      (remove && (dueOn !== undefined || discounts !== undefined))) return invalid();
  const filter = { _id: req.params.id, status: 'draft', __v, issueClaim: null, number: null };
  const stale = () => res.status(409).json({ message: 'پیش‌نویس تغییر کرده یا در دسترس نیست.' });
  const draft = await Bill.findOne(filter);
  if (!draft) return stale();
  if (draft.batch && !hasPermission(req.actorRoles, permissions.createChargeBills)) {
    return res.status(403).json({ message: 'اجازه ویرایش پیش‌نویس شارژ را ندارید.' });
  }
  if (remove) {
    // Archive without revalidating a potentially obsolete tariff or owner.
    const result = await Bill.collection.updateOne({ ...filter, _id: draft._id, discarded: null }, {
      $set: { discarded: { by: req.user._id, at: new Date() }, updatedAt: new Date() }, $inc: { __v: 1 },
    });
    if (result.matchedCount) await syncBatch(draft.batch);
    return result.matchedCount ? res.json({ deleted: true }) : stale();
  }
  if (dueOn === undefined && discounts === undefined) return invalid();
  if (dueOn !== undefined) {
    if (typeof dueOn !== 'string' || normalizeDigits(dueOn) < tehranToday()) return invalid();
    draft.dueOn = dueOn;
  }
  if (discounts !== undefined) {
    if (!Array.isArray(discounts) || !discounts.length) return invalid();
    const seen = new Set();
    for (const row of discounts) {
      const line = isId(row?.line) && draft.lines.id(row.line);
      if (!line?.charge || seen.has(line.id) || !Number.isSafeInteger(row.discount) ||
          row.discount < 0 || row.discount > line.amount) return invalid();
      seen.add(line.id);
      line.discount = row.discount;
    }
  }
  try {
    await draft.save();
    await syncBatch(draft.batch);
    return res.json({ bill: draft });
  } catch (error) {
    if (error.name === 'ValidationError') return invalid();
    if (['VersionError', 'DocumentNotFoundError', 'RangeError', 'Error'].includes(error.name)) return stale();
    throw error;
  }
}

export async function listBills(req, res) {
  const { search = '', status = '', page = '1', service = '' } = req.query;
  if (![search, status, page, service].every(v => typeof v === 'string') ||
      search.length > 120 || !['', ...active, 'cancelled', 'draft', 'overdue'].includes(status) ||
      (service && !/^[a-z][a-z0-9-]{0,60}$/.test(service)) ||
      !/^[1-9]\d{0,7}$/.test(page)) return res.status(400).json({ message: 'فیلتر قبض معتبر نیست.' });
  const filter = {};
  const today = tehranToday();
  if (status === 'overdue') Object.assign(filter, { status: { $in: ['issued', 'partial'] }, dueOn: { $lt: today }, $expr: { $gt: ['$total', '$paid'] } });
  else if (status) filter.status = status;
  if (service) filter['lines.serviceCode'] = service === 'charge'
    ? { $in: ['charge', 'charge-fixed', 'charge-variable'] } : service;
  const term = normalizeDigits(search).trim();
  if (term) {
    const literal = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const users = await User.find({ name: literal }).distinct('_id');
    filter.$or = [{ number: literal }, { contractor: { $in: users } }];
    if (/^\d+$/.test(term) && Number.isSafeInteger(Number(term))) {
      const contract = await Contract.findOne({ contractNumber: Number(term) }).select('_id');
      if (contract) filter.$or.push({ 'lines.contracts': contract._id });
    }
  }
  const [rows, total] = await Promise.all([
    Bill.find(filter).sort({ createdAt: -1, _id: -1 }).skip((Number(page) - 1) * limit).limit(limit)
      .select('number contractor issuedOn dueOn status total paid lines.serviceTitle lines.charge.start lines.charge.end').populate('contractor', 'name').lean(),
    Bill.countDocuments(filter),
  ]);
  res.json({ bills: rows.map(({ lines, ...row }) => ({ ...row,
    ...(lines[0]?.charge && { chargePeriod: { start: lines[0].charge.start, end: lines.at(-1).charge.end } }),
    services: [...new Set(lines.map(l => l.serviceTitle))],
    overdue: ['issued', 'partial'].includes(row.status) && row.total > row.paid && row.dueOn < today })),
    total, pages: Math.ceil(total / limit) });
}

export async function billDetails(req, res) {
  if (!isId(req.params.id)) return missing(res);
  const bill = await Bill.findById(req.params.id).populate('contractor issuedBy cancellation.by', 'name')
    .populate('lines.contracts', 'contractNumber').lean();
  if (!bill) return missing(res);
  const settings = await SystemSettings.findById('system').select('company').lean();
  res.json({ bill, company: settings?.company });
}

// Preserve a shared boundary, including bills issued before adjacentBill was introduced.
export async function releaseBill(bill) {
  if (bill.settlementOf) {
    await Bill.updateOne({ _id: bill.settlementOf, settledBy: bill._id },
      { $unset: { settledBy: 1 }, $inc: { __v: 1 } });
  }
  const boundaries = new Set(bill.lines.filter(l => l.water)
    .flatMap(l => [String(l.water.fromReading), String(l.water.toReading)]));
  for (const id of boundaries) {
    for (;;) {
      const reading = await WaterReading.findById(id).select('activeBill adjacentBill __v').lean();
      if (!reading) break;
      const primary = bill._id.equals(reading.activeBill);
      if (!primary && !bill._id.equals(reading.adjacentBill)) break;
      let other = primary ? reading.adjacentBill : reading.activeBill;
      if (!other) {
        const adjacent = await Bill.findOne({ _id: { $ne: bill._id }, status: { $in: active },
          $or: [{ 'lines.water.fromReading': id }, { 'lines.water.toReading': id }] }).select('_id');
        other = adjacent?._id;
      }
      const result = await WaterReading.updateOne({ _id: id, __v: reading.__v },
        { $set: { activeBill: other ?? null }, $unset: { adjacentBill: 1 }, $inc: { __v: 1 } });
      if (result.matchedCount) break;
    }
  }
  await WaterSubscription.updateMany({ 'billedPeriods.bill': bill._id },
    { $pull: { billedPeriods: { bill: bill._id } }, $inc: { __v: 1 } });
}

export async function cancelBill(req, res) {
  if (!isId(req.params.id)) return missing(res);
  const reason = req.body?.reason;
  if (typeof reason !== 'string' || !reason.trim() || reason.length > 1000) {
    return res.status(400).json({ message: 'دلیل ابطال الزامی است.' });
  }
  const bill = await Bill.findById(req.params.id);
  if (!bill) return missing(res);
  if (bill.status === 'cancelled') {
    if (!bill.lines[0]?.charge) await releaseBill(bill);
    return res.status(409).json({ message: 'این قبض قبلاً باطل شده است.' });
  }
  if (bill.settledBy) return res.status(409).json({ message: 'ابتدا قبض تسویه را باطل کنید.' });
  if (bill.paid || bill.status === 'draft') {
    return res.status(409).json({ message: 'قبض پیش‌نویس یا دارای پرداخت قابل ابطال نیست.' });
  }
  if (await Payment.exists({ bill: bill._id, status: { $in: ['review', 'pending', 'approved'] } })) {
    return res.status(409).json({ message: 'ابتدا پرداخت‌های ثبت‌شده برای این قبض را تعیین تکلیف کنید.' });
  }
  if (bill.lines[0]?.charge && await Payment.exists({ $or: [
    { 'allocations.bill': bill._id }, { 'operation.rows.bill': bill._id },
  ] })) return res.status(409).json({ message: 'ابتدا تخصیص پرداخت یا عملیات بازگشت چک را تعیین تکلیف کنید.' });
  if (bill.lines[0]?.charge && await TaxInvoice.exists({ bill: bill._id })) {
    return res.status(409).json({ message: 'ابتدا وضعیت سند مالیاتی شارژ را تعیین تکلیف کنید.' });
  }
  bill.status = 'cancelled';
  bill.cancellation = { reason, by: req.user._id, at: new Date() };
  try { await bill.save(); }
  catch (err) {
    if (err.name === 'VersionError') return res.status(409).json({ message: 'قبض تغییر کرده است. دوباره بررسی کنید.' });
    throw err;
  }
  if (!bill.lines[0]?.charge) await releaseBill(bill);
  await syncBatch(bill.batch);
  res.json({ number: bill.number, status: bill.status });
}
