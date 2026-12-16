import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { parseDate } from '../utils/subscriptionFields.js';
import { normalizeDigits } from '../utils/normalize.js';
import Service, { sourceTypes } from './Service.js';
import Contract from './Contract.js';
import WaterSubscription from './WaterSubscription.js';
import WaterReading from './WaterReading.js';
import WaterTariff from './WaterTariff.js';
import { formatJalaliDate } from '../utils/date.js';
import { waterCost } from '../utils/waterCost.js';

const ref = model => ({ type: mongoose.Schema.Types.ObjectId, ref: model, required: true });
const money = (initial) => ({ type: Number, required: true, min: 0, default: initial, validate: Number.isSafeInteger });
const date = { type: String, required: true, set: normalizeDigits, validate: s => !!parseDate(s) };
const water = new mongoose.Schema({
  fromReading: ref('WaterReading'), toReading: ref('WaterReading'), tariff: ref('WaterTariff'),
  start: date, end: date, days: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  vatRate: { type: Number, required: true, min: 0, max: 100 },
  isEstimated: { type: Boolean, default: false },
}, { _id: false });

const line = new mongoose.Schema({
  service: ref('Service'),
  serviceCode: { type: String, required: true },
  serviceTitle: { type: String, required: true },
  contracts: [ref('Contract')],
  sourceType: { type: String, required: true, enum: sourceTypes },
  sourceId: { type: mongoose.Schema.Types.ObjectId, required: true },
  description: { type: String, trim: true, maxlength: 1000 },
  quantity: { type: Number, required: true, min: 0, validate: Number.isFinite },
  unit: { type: String, required: true, trim: true },
  rate: money(), amount: money(), tax: money(0), total: money(), paid: money(0),
  water,
});

const schema = new mongoose.Schema({
  number: { type: String, required: true, unique: true, immutable: true,
    default: () => 'B-' + randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase() },
  contractor: ref('User'),
  issuedBy: ref('User'),
  issuedOn: date, dueOn: date,
  lines: { type: [line], required: true, validate: rows => rows.length > 0 },
  subtotal: money(), tax: money(), total: money(), paid: money(),
  previousBalance: { type: Number, default: 0, required: true, validate: Number.isSafeInteger },
  status: { type: String, enum: ['draft', 'issued', 'partial', 'paid', 'cancelled'], required: true, default: 'draft' },
  description: { type: String, trim: true, maxlength: 2000 },
  cancellation: new mongoose.Schema({
    reason: { type: String, trim: true, required: true, maxlength: 1000 },
    by: ref('User'), at: { type: Date, required: true },
  }, { _id: false }),
}, { timestamps: true, optimisticConcurrency: true });

schema.index({ contractor: 1, status: 1, dueOn: 1 });
schema.index({ 'lines.sourceId': 1, status: 1 });

// Resolve references once, before issue. Later payments must retain the original service labels.
async function resolveSources(bill) {
  const sources = bill.lines.map(l => l.sourceId);
  const [services, subscriptions] = await Promise.all([
    Service.find({ _id: { $in: bill.lines.map(l => l.service) }, isActive: true }).lean(),
    WaterSubscription.find({ _id: { $in: sources } }).select('contracts').lean(),
  ]);
  const ids = new Set();
  const periods = new Map();
  for (const item of bill.lines) {
    const service = services.find(s => s._id.equals(item.service));
    if (!service) throw new Error('خدمت فعال پیدا نشد.');
    item.serviceCode = service.code;
    item.serviceTitle = service.title;
    item.unit = service.unit;
    item.sourceType = service.sourceType;
    if (service.sourceType === 'WaterSubscription') {
      const sub = subscriptions.find(s => s._id.equals(item.sourceId));
      if (!sub || !item.water || item.water.start >= item.water.end ||
          item.water.fromReading?.equals(item.water.toReading)) throw new Error('منبع یا بازه آب معتبر نیست.');
      item.contracts = sub.contracts;
      const { fromReading, toReading } = item.water;
      const key = [item.sourceId, fromReading, toReading].join(':');
      if (!periods.has(key)) periods.set(key, []);
      periods.get(key).push(item);
    } else {
      if (item.water) throw new Error('اطلاعات آب برای این خدمت مجاز نیست.');
      item.contracts = [item.sourceId];
    }
    for (const id of item.contracts) ids.add(String(id));
  }
  const count = await Contract.countDocuments({ _id: { $in: [...ids] }, user: bill.contractor });
  if (count !== ids.size) throw new Error('تمام قراردادها باید متعلق به پیمانکار قبض باشند.');
  const ranges = [];
  for (const items of periods.values()) {
    const { sourceId, water } = items[0];
    const expected = await bill.constructor.waterLines(sourceId, water.fromReading, water.toReading);
    const start = expected[0].water.start;
    const end = expected.at(-1).water.end;
    if (ranges.some(r => r.id.equals(sourceId) && start < r.end && end > r.start)) {
      throw new Error('بازه مصرف آب در این قبض تکراری است.');
    }
    ranges.push({ id: sourceId, start, end });
    const matches = expected.length === items.length && expected.every(part => items.some(item =>
      item.service.equals(part.service) && item.water.tariff?.equals(part.water.tariff) &&
      ['start', 'end', 'days', 'vatRate'].every(field => item.water[field] === part.water[field]) &&
      !item.water.isEstimated && ['quantity', 'rate', 'amount', 'tax'].every(field => item[field] === part[field])));
    if (!matches) throw new Error('ردیف‌های آب با قرائت‌ها و تعرفه دوره مطابقت ندارند.');
  }
}

schema.pre('validate', async function () {
  if (!this.lines?.length || this.lines.some(l => !l?.service || !l.sourceId)) {
    return this.invalidate('lines', 'حداقل یک ردیف با خدمت و منبع معتبر لازم است.');
  }
  if (this.dueOn < this.issuedOn) this.invalidate('dueOn', 'سررسید قبل از صدور است.');
  if (this.isNew || this.status === 'draft' || this.$locals.originalStatus === 'draft') await resolveSources(this);
  let subtotal = 0, tax = 0, paid = 0;
  for (const item of this.lines) {
    item.total = item.amount + item.tax;
    if (item.paid > item.total) item.invalidate('paid', 'مبلغ پرداختی بیشتر از مبلغ ردیف است.');
    subtotal += item.amount;
    tax += item.tax;
    paid += item.paid;
  }
  Object.assign(this, { subtotal, tax, paid, total: subtotal + tax });
  if ((this.status === 'cancelled') !== !!this.cancellation) this.invalidate('status', 'مشخصات ابطال را بررسی کنید.');
  if (['draft', 'cancelled'].includes(this.status)) {
    if (paid) this.invalidate('paid', 'ابتدا تخصیص پرداخت را برگردانید.');
  } else {
    this.status = paid === this.total ? 'paid' : paid ? 'partial' : 'issued';
  }
});

function track(bill) { bill.$locals.originalStatus = bill.status; }
schema.post('init', track);
schema.post('save', track);
schema.pre('save', function () {
  const original = this.$locals.originalStatus;
  if (!original || original === 'draft') return;
  if (original === 'cancelled' || this.status === 'draft' ||
      this.directModifiedPaths().some(path => !/^(status|paid|updatedAt|cancellation(\..*)?|lines\.\d+\.paid)$/.test(path))) {
    throw new Error('تغییر مشخصات قبض صادرشده مجاز نیست.');
  }
});

schema.methods.outstanding = function (codes) {
  if (!['issued', 'partial'].includes(this.status)) return 0;
  return this.lines.reduce((sum, item) =>
    sum + (!codes || codes.includes(item.serviceCode) ? item.total - item.paid : 0), 0);
};

schema.methods.isOverdue = function (asOf) {
  const day = normalizeDigits(asOf);
  if (!parseDate(day)) throw new RangeError('تاریخ بررسی سررسید معتبر نیست.');
  return this.outstanding() > 0 && this.dueOn < day;
};

// Build one pair per tariff, independent of how many contracts share the meter.
schema.statics.waterLines = async function (sourceId, fromReading, toReading) {
  const readings = await WaterReading.find({ subscription: sourceId, _id: { $in: [fromReading, toReading] },
    cancelled: { $ne: true }, value: { $type: 'number' }, isEstimated: false }).sort({ readingDate: 1 }).lean();
  const [first, last] = readings;
  if (!last || !first._id.equals(fromReading)) throw new Error('دو قرائت واقعی به ترتیب تاریخ لازم است.');
  const from = formatJalaliDate(first.readingDate);
  const to = formatJalaliDate(last.readingDate);
  const tariffs = await WaterTariff.find({ effectiveFrom: { $lt: to } }).sort({ effectiveFrom: 1 }).lean();
  const result = waterCost(from, to, last.value - first.value, tariffs);
  const services = await Service.find({ code: { $in: ['water', 'water-fee'] }, isActive: true }).lean();
  if (services.length !== 2) throw new Error('خدمات آب و آبونمان را فعال کنید.');
  const serviceId = code => services.find(s => s.code === code)._id;
  return result.lines.flatMap(part => {
    const { tariff, start, end, days, vatRate, usage, fixed, vat } = part;
    const water = { fromReading, toReading, tariff, start, end, days, vatRate };
    // Keep VAT identical to the preview even when separate rounding differs by one rial.
    const usageTax = Number((BigInt(usage) * BigInt(Math.round(vatRate * 100)) + 5000n) / 10000n);
    return [
      { service: serviceId('water'), sourceId, water, quantity: part.volume, rate: part.waterRate,
        amount: usage, tax: usageTax, description: part.title },
      { service: serviceId('water-fee'), sourceId, water, quantity: part.feeMonths, rate: part.monthlyFixedFee,
        amount: fixed, tax: vat - usageTax, description: part.title },
    ];
  });
};

schema.statics.waterDebt = async function (contractor) {
  const [result] = await this.aggregate([
    { $match: { contractor: new mongoose.Types.ObjectId(contractor), status: { $in: ['issued', 'partial'] } } },
    { $unwind: '$lines' },
    { $match: { 'lines.serviceCode': { $in: ['water', 'water-fee'] } } },
    { $group: { _id: null, balance: { $sum: { $subtract: ['$lines.total', '$lines.paid'] } } } },
  ]);
  return result?.balance ?? 0;
};

export default mongoose.model('Bill', schema);
