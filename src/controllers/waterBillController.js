import { defaultDueOn } from './systemSettingsController.js';
import { createHash } from 'node:crypto';
import Bill from '../models/Bill.js';
import { releaseBill } from './billController.js';
import Contract from '../models/Contract.js';
import WaterReading from '../models/WaterReading.js';
import WaterSubscription from '../models/WaterSubscription.js';
import { isId, parseDate, tehranToday } from '../utils/subscriptionFields.js';
import { normalizeDigits } from '../utils/normalize.js';
import { formatJalaliDate } from '../utils/date.js';
import { consumptionWarning } from '../utils/waterConsumption.js';

const actual = { cancelled: { $ne: true }, value: { $type: 'number' }, isEstimated: false };
const billable = { $or: [actual, { cancelled: { $ne: true }, isEstimated: true }] };
const conflict = 'بازه قبلاً صورتحساب شده یا اطلاعات تغییر کرده است. پیش‌نمایش را به‌روز کنید.';
const fail = (res, message, status = 400) => res.status(status).json({ message });

export async function billingOptions(req, res) {
  const { id } = req.params;
  if (!isId(id)) return fail(res, 'شناسه انشعاب معتبر نیست.');
  if (!await WaterSubscription.exists({ _id: id })) return fail(res, 'انشعاب پیدا نشد.', 404);
  const [rows, bills] = await Promise.all([
    WaterReading.find({ subscription: id, ...billable }).select('readingDate value isEstimated estimatedConsumption').sort({ readingDate: -1 }).lean(),
    Bill.find({ 'lines.sourceId': id, status: { $ne: 'draft' } }).sort({ createdAt: -1 })
      .select('number issuedOn dueOn total paid status lines settledBy settlementNumber').lean(),
  ]);
  return res.json({
    defaultDueOn: await defaultDueOn(),
    estimates: rows.filter(r => r.isEstimated).map(r => ({
      id: r._id, date: formatJalaliDate(r.readingDate), volume: r.estimatedConsumption,
    })),
    readings: rows.filter(r => !r.isEstimated).map(r => ({ id: r._id, date: formatJalaliDate(r.readingDate), value: r.value })),
    bills: bills.map(({ lines, ...bill }) => {
      const periods = lines.filter(l => l.sourceId.equals(id) && l.water).map(l => l.water);
      return { ...bill, isEstimated: periods.some(p => p.isEstimated), start: periods[0]?.start, end: periods.at(-1)?.end };
    }),
  });
}

const reject = (message, status = 400) => ({ status, body: { message } });

export async function calculateBill(id, actor, input, issue, smart = null) {
  const { fromReading, toReading, dueOn, token } = input;
  const issuedOn = tehranToday();
  if (![id, fromReading, toReading].every(isId) || !parseDate(dueOn) || normalizeDigits(dueOn) < issuedOn) {
    return reject('دو قرائت و سررسید امروز یا پس از آن را انتخاب کنید.');
  }
  const branch = smart?.branch ?? await WaterSubscription.findById(id).select('contracts __v').lean();
  if (!branch) return reject('انشعاب پیدا نشد.', 404);
  const contracts = await Contract.find({ _id: { $in: branch.contracts } }).select('user waterReviewRequired').lean();
  const owner = contracts[0];
  if (!owner || contracts.length !== branch.contracts.length ||
      contracts.some(c => c.waterReviewRequired || !c.user.equals(owner.user))) {
    return reject('مالکیت انشعاب آب نیازمند بررسی یا تفکیک است.', 409);
  }
  const readings = await WaterReading.find({ subscription: id, ...billable, _id: { $in: [fromReading, toReading] } })
    .select('readingDate value assessment isEstimated estimatedConsumption __v').sort({ readingDate: 1 }).lean();
  const [first, last] = readings;
  if (!owner || !last || first.isEstimated || !first._id.equals(fromReading) ||
      first.readingDate >= last.readingDate || (smart && last.isEstimated)) {
    return reject('شروع دوره باید قرائت واقعی و قبل از پایان دوره باشد.');
  }
  const start = formatJalaliDate(first.readingDate);
  const end = formatJalaliDate(last.readingDate);
  const overlap = { start: { $lt: end }, end: { $gt: start } };
  const parent = !smart && !last.isEstimated && await Bill.findOne({
    contractor: owner.user, status: { $in: ['issued', 'partial', 'paid'] }, settledBy: null,
    lines: { $elemMatch: { sourceId: id, 'water.isEstimated': true, 'water.fromReading': fromReading } },
  }).lean();
  const reservedStart = parent ? parent.lines.map(l => l.water.end).sort().at(-1) : start;
  if (reservedStart > end) return reject('پایان دوره تسویه باید در تاریخ علی‌الحساب یا پس از آن باشد.');
  if (await Bill.exists({ ...(parent && { _id: { $ne: parent._id } }), status: { $in: ['issued', 'partial', 'paid'] },
    lines: { $elemMatch: { sourceId: id, 'water.start': overlap.start, 'water.end': overlap.end } } })) {
    return reject(conflict, 409);
  }
  const alerts = await WaterReading.find({ subscription: id, cancelled: { $ne: true },
    readingDate: { $gt: first.readingDate, $lte: last.readingDate },
    $or: [{ 'assessment.alerts.0': { $exists: true } }, { 'assessment.consumption': 0 }, { isEstimated: true }],
  }).select('readingDate assessment isEstimated').lean();
  const warnings = alerts.map(r => formatJalaliDate(r.readingDate) + ' · ' +
    (r.isEstimated && last.isEstimated ? (r._id.equals(last._id) ? 'قبض بر اساس حجم علی‌الحساب انتخاب‌شده صادر می‌شود.' : 'این علی‌الحساب در مبلغ قبض لحاظ نشده است.') :
      r.isEstimated && parent ? 'فقط مبلغ قبض علی‌الحساب صادرشده از هزینه واقعی کسر می‌شود.' :
      r.isEstimated ? 'قرائت علی‌الحساب در این بازه وجود دارد. فقط اختلاف دو عدد واقعی محاسبه شده است.' :
      consumptionWarning(r.assessment)));
  if (smart && alerts.some(r => r.isEstimated || r.assessment?.consumption === 0)) {
    return reject('مصرف صفر یا علی‌الحساب در دوره وجود دارد. بررسی دستی لازم است.');
  }
  let bill;
  try {
    const lines = await Bill.waterLines(id, fromReading, toReading);
    bill = new Bill({ lines, settlementOf: parent?._id, issuedBy: actor, issuance: smart ? 'smart' : 'manual', contractor: owner.user, issuedOn, dueOn,
      previousBalance: await Bill.waterDebt(owner.user), status: 'issued' });
    await bill.validate();
  } catch (error) {
    if (error instanceof RangeError || error.name === 'Error') return reject(error.message);
    if (error.name === 'ValidationError') return reject('اطلاعات قبض معتبر نیست.');
    throw error;
  }
  const summary = { issuedOn, dueOn: bill.dueOn, start, end, isEstimated: last.isEstimated,
    volume: last.isEstimated ? last.estimatedConsumption : last.value - first.value,
    settlement: parent ? { number: parent.number, amount: parent.total,
      volume: parent.lines.filter(l => l.serviceCode === 'water').reduce((sum, l) => sum + l.quantity, 0) } : null,
    previousBalance: bill.previousBalance, warnings, subtotal: bill.subtotal, tax: bill.tax, total: bill.total,
    lines: bill.lines.map(l => ({ title: l.serviceTitle, tariff: l.description, ...l.water.toObject(),
      quantity: l.quantity, unit: l.unit, rate: l.rate, amount: l.amount, tax: l.tax, deduction: l.deduction + l.deductedTax, total: l.total })) };
  // Earlier bills in this batch may increase the same owner's informational balance.
  const snapshot = smart ? { ...summary, previousBalance: undefined, rules: smart.rules } : summary;
  const fingerprint = createHash('sha256').update(JSON.stringify([id, owner.user, branch.contracts, readings, snapshot])).digest('hex');
  if (smart && bill.total < smart.rules.minAmount) return reject('مبلغ قبض کمتر از حداقل تعیین‌شده است.');
  if (!issue) return { status: 200, body: { ...summary, token: fingerprint } };
  if (token !== fingerprint) return reject(conflict, 409);

  // Reserve the half-open interval atomically on standalone MongoDB.
  const reserved = await WaterSubscription.updateOne({ _id: id, __v: branch.__v,
    billedPeriods: { $not: { $elemMatch: { ...overlap, ...(parent && { bill: { $ne: parent._id } }) } } } },
  { $push: { billedPeriods: { start: reservedStart, end, bill: bill._id } }, $inc: { __v: 1 } });
  if (!reserved.matchedCount) return reject(conflict, 409);
  try {
    if (parent) {
      const held = await Bill.updateOne({ _id: parent._id, __v: parent.__v, settledBy: null,
        status: { $in: ['issued', 'partial', 'paid'] } },
      { $set: { settledBy: bill._id }, $inc: { __v: 1 } });
      if (!held.matchedCount) throw new Error(conflict);
    }
    // The protected parent already holds the initial reading.
    for (const reading of parent ? [last] : readings) {
      // An adjacent bill can already protect the shared boundary.
      const locked = await WaterReading.updateOne({ _id: reading._id, __v: reading.__v, ...billable, activeBill: null },
        { $set: { activeBill: bill._id }, $inc: { __v: 1 } });
      if (!locked.matchedCount) {
        const shared = await WaterReading.findOne({ _id: reading._id, __v: reading.__v, ...billable })
          .select('activeBill').lean();
        if (!shared?.activeBill || !await Bill.exists({ _id: shared.activeBill,
          status: { $in: ['issued', 'partial', 'paid'] }, 'lines.sourceId': id,
          $or: [{ 'lines.water.fromReading': reading._id }, { 'lines.water.toReading': reading._id }] })) {
          throw new Error(conflict);
        }
        const held = await WaterReading.updateOne({ _id: reading._id, __v: reading.__v,
          activeBill: shared.activeBill, adjacentBill: null },
        { $set: { adjacentBill: bill._id }, $inc: { __v: 1 } });
        if (!held.matchedCount) throw new Error(conflict);
      }
    }
    await bill.save();
  } catch (error) {
    if (!await Bill.exists({ _id: bill._id })) {
      await releaseBill(bill);
      if (error.name === 'Error' || error.name === 'ValidationError') return reject(conflict, 409);
      throw error;
    }
  }
  return { status: 201, body: { ...summary, number: bill.number } };
}

async function calculate(req, res, issue) {
  const { status, body } = await calculateBill(req.params.id, req.user._id, req.body ?? {}, issue);
  return res.status(status).json(body);
}

export const previewBill = (req, res) => calculate(req, res, false);
export const issueBill = (req, res) => calculate(req, res, true);
