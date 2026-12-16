import { createHash } from 'node:crypto';
import Bill from '../models/Bill.js';
import Contract from '../models/Contract.js';
import WaterReading from '../models/WaterReading.js';
import WaterSubscription from '../models/WaterSubscription.js';
import { isId, parseDate, tehranToday } from '../utils/subscriptionFields.js';
import { normalizeDigits } from '../utils/normalize.js';
import { formatJalaliDate } from '../utils/date.js';
import { consumptionWarning } from '../utils/waterConsumption.js';

const actual = { cancelled: { $ne: true }, value: { $type: 'number' }, isEstimated: false };
const conflict = 'بازه قبلاً صورتحساب شده یا اطلاعات تغییر کرده است. پیش‌نمایش را به‌روز کنید.';
const fail = (res, message, status = 400) => res.status(status).json({ message });

export async function billingOptions(req, res) {
  const { id } = req.params;
  if (!isId(id)) return fail(res, 'شناسه انشعاب معتبر نیست.');
  if (!await WaterSubscription.exists({ _id: id })) return fail(res, 'انشعاب پیدا نشد.', 404);
  const [rows, bills] = await Promise.all([
    WaterReading.find({ subscription: id, ...actual }).select('readingDate value').sort({ readingDate: -1 }).lean(),
    Bill.find({ 'lines.sourceId': id, status: { $ne: 'draft' } }).sort({ createdAt: -1 })
      .select('number issuedOn dueOn total paid status lines').lean(),
  ]);
  return res.json({
    readings: rows.map(r => ({ id: r._id, date: formatJalaliDate(r.readingDate), value: r.value })),
    bills: bills.map(({ lines, ...bill }) => {
      const periods = lines.filter(l => l.sourceId.equals(id) && l.water).map(l => l.water);
      return { ...bill, start: periods[0]?.start, end: periods.at(-1)?.end };
    }),
  });
}

async function calculate(req, res, issue) {
  const { id } = req.params;
  const { fromReading, toReading, dueOn, token } = req.body ?? {};
  const issuedOn = tehranToday();
  if (![id, fromReading, toReading].every(isId) || !parseDate(dueOn) || normalizeDigits(dueOn) < issuedOn) {
    return fail(res, 'دو قرائت و سررسید امروز یا پس از آن را انتخاب کنید.');
  }
  const branch = await WaterSubscription.findById(id).select('contracts __v').lean();
  if (!branch) return fail(res, 'انشعاب پیدا نشد.', 404);
  const owner = await Contract.findById(branch.contracts[0]).select('user').lean();
  const readings = await WaterReading.find({ subscription: id, ...actual, _id: { $in: [fromReading, toReading] } })
    .select('readingDate value assessment __v').sort({ readingDate: 1 }).lean();
  const [first, last] = readings;
  if (!owner || !last || !first._id.equals(fromReading)) return fail(res, 'دو قرائت واقعی به ترتیب تاریخ لازم است.');
  const start = formatJalaliDate(first.readingDate);
  const end = formatJalaliDate(last.readingDate);
  const overlap = { start: { $lt: end }, end: { $gt: start } };
  if (await Bill.exists({ status: { $in: ['issued', 'partial', 'paid'] },
    lines: { $elemMatch: { sourceId: id, 'water.start': overlap.start, 'water.end': overlap.end } } })) {
    return fail(res, conflict, 409);
  }
  const alerts = await WaterReading.find({ subscription: id, cancelled: { $ne: true },
    readingDate: { $gt: first.readingDate, $lte: last.readingDate },
    $or: [{ 'assessment.alerts.0': { $exists: true } }, { 'assessment.consumption': 0 }, { isEstimated: true }],
  }).select('readingDate assessment isEstimated').lean();
  const warnings = alerts.map(r => formatJalaliDate(r.readingDate) + ' · ' +
    (r.isEstimated ? 'قرائت علی‌الحساب در این بازه وجود دارد. فقط اختلاف دو عدد واقعی محاسبه شده است.' :
      consumptionWarning(r.assessment)));
  let bill;
  try {
    const lines = await Bill.waterLines(id, fromReading, toReading);
    bill = new Bill({ lines, issuedBy: req.user._id, contractor: owner.user, issuedOn, dueOn,
      previousBalance: await Bill.waterDebt(owner.user), status: 'issued' });
    await bill.validate();
  } catch (error) {
    if (error instanceof RangeError || error.name === 'Error') return fail(res, error.message);
    if (error.name === 'ValidationError') return fail(res, 'اطلاعات قبض معتبر نیست.');
    throw error;
  }
  const summary = { issuedOn, dueOn: bill.dueOn, start, end, volume: last.value - first.value,
    previousBalance: bill.previousBalance, warnings, subtotal: bill.subtotal, tax: bill.tax, total: bill.total,
    lines: bill.lines.map(l => ({ title: l.serviceTitle, tariff: l.description, ...l.water.toObject(),
      quantity: l.quantity, unit: l.unit, rate: l.rate, amount: l.amount, tax: l.tax, total: l.total })) };
  const fingerprint = createHash('sha256').update(JSON.stringify([id, branch.contracts, readings, summary])).digest('hex');
  if (!issue) return res.json({ ...summary, token: fingerprint });
  if (token !== fingerprint) return fail(res, conflict, 409);

  // Reserve the half-open interval atomically on standalone MongoDB.
  const reserved = await WaterSubscription.updateOne({ _id: id, __v: branch.__v,
    billedPeriods: { $not: { $elemMatch: overlap } } },
  { $push: { billedPeriods: { start, end, bill: bill._id } }, $inc: { __v: 1 } });
  if (!reserved.matchedCount) return fail(res, conflict, 409);
  try {
    for (const reading of readings) {
      // An adjacent bill can already protect the shared boundary.
      const locked = await WaterReading.updateOne({ _id: reading._id, __v: reading.__v, ...actual, activeBill: null },
        { $set: { activeBill: bill._id }, $inc: { __v: 1 } });
      if (!locked.matchedCount) {
        const shared = await WaterReading.findOne({ _id: reading._id, __v: reading.__v, ...actual })
          .select('activeBill').lean();
        if (!shared?.activeBill || !await Bill.exists({ _id: shared.activeBill,
          status: { $in: ['issued', 'partial', 'paid'] }, 'lines.sourceId': id,
          $or: [{ 'lines.water.fromReading': reading._id }, { 'lines.water.toReading': reading._id }] })) {
          throw new Error(conflict);
        }
      }
    }
    await bill.save();
  } catch (error) {
    if (!await Bill.exists({ _id: bill._id })) {
      await WaterReading.updateMany({ activeBill: bill._id }, { $unset: { activeBill: 1 }, $inc: { __v: 1 } });
      await WaterSubscription.updateOne({ _id: id }, { $pull: { billedPeriods: { bill: bill._id } }, $inc: { __v: 1 } });
      if (error.name === 'Error' || error.name === 'ValidationError') return fail(res, conflict, 409);
      throw error;
    }
  }
  return res.status(201).json({ ...summary, number: bill.number });
}

export const previewBill = (req, res) => calculate(req, res, false);
export const issueBill = (req, res) => calculate(req, res, true);
