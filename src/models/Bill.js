import mongoose from 'mongoose';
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

const signedMoney = () => ({ type: Number, required: true, validate: Number.isSafeInteger });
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
  rate: money(), amount: money(), tax: money(0), deduction: money(0), deductedTax: money(0), total: signedMoney(), paid: money(0),
  water,
});

const BillCounter = mongoose.model('BillCounter', new mongoose.Schema({
  _id: String, sequence: Number,
}, { versionKey: false }));

const schema = new mongoose.Schema({
  number: { type: String, required() { return !this.isNew; }, unique: true, immutable: true },
  contractor: ref('User'),
  issuedBy: ref('User'),
  issuance: { type: String, enum: ['manual', 'smart'], default: 'manual' },
  issuedOn: date, dueOn: date,
  lines: { type: [line], required: true, validate: rows => rows.length > 0 },
  paymentOperations: { type: [mongoose.Schema.Types.ObjectId], default: undefined, select: false },
  settlementOf: { type: mongoose.Schema.Types.ObjectId, ref: 'Bill' },
  settledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Bill' },
  settlementNumber: String,
  subtotal: signedMoney(), tax: signedMoney(), total: signedMoney(), paid: money(),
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
  if (count !== ids.size) throw new Error('تمام قراردادها باید متعلق به طرف قرارداد قبض باشند.');
  for (const item of bill.lines) {
    item.deduction = 0;
    item.deductedTax = 0;
  }
  if (bill.settlementOf) {
    const parent = await bill.constructor.findOne({ _id: bill.settlementOf, contractor: bill.contractor,
      status: { $in: ['issued', 'partial', 'paid'] }, $or: [{ settledBy: null }, { settledBy: bill._id }] }).lean();
    if (!parent || periods.size !== 1 || bill.issuance !== 'manual' ||
        bill.lines.some(l => !l.water || l.water.isEstimated)) throw new Error('قبض مبنای تسویه معتبر نیست.');
    bill.settlementNumber = parent.number;
    applyEstimate(bill.lines, parent.lines);
  }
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
      item.water.isEstimated === part.water.isEstimated && ['quantity', 'rate', 'amount', 'tax'].every(field => item[field] === part[field])));
    if (!matches) throw new Error('ردیف‌های آب با قرائت‌ها و تعرفه دوره مطابقت ندارند.');
  }
}

// Deduct the original rounded amounts, even when rates changed during the period.
export function applyEstimate(lines, previous) {
  const end = lines.map(l => l.water.end).sort().at(-1);
  for (const old of previous) {
    const item = lines.find(l => old.water?.isEstimated && l.sourceId.equals(old.sourceId) &&
      l.water.fromReading.equals(old.water.fromReading) && l.water.tariff.equals(old.water.tariff) &&
      l.serviceCode === old.serviceCode);
    if (!item || old.water.end > end) throw new Error('بازه یا تعرفه قبض علی‌الحساب با تسویه سازگار نیست.');
    item.deduction += old.amount;
    item.deductedTax += old.tax;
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
    item.total = item.amount + item.tax - item.deduction - item.deductedTax;
    if (item.paid > Math.max(0, item.total)) item.invalidate('paid', 'مبلغ پرداختی بیشتر از مبلغ ردیف است.');
    subtotal += item.amount - item.deduction;
    tax += item.tax - item.deductedTax;
    paid += item.paid;
  }
  Object.assign(this, { subtotal, tax, paid, total: subtotal + tax });
  if (paid > Math.max(0, this.total)) this.invalidate('paid', 'پرداخت از مانده تسویه بیشتر است.');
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
// Previews validate without saving. Reserve a number only after validation succeeds.
schema.pre('save', async function () {
  if (!this.isNew || this.number) return;
  const year = this.issuedOn.slice(0, 4);
  const counter = await BillCounter.findOneAndUpdate(
    { _id: year }, { $inc: { sequence: 1 } }, { upsert: true, returnDocument: 'after' },
  );
  this.number = year + '-' + String(counter.sequence).padStart(5, '0');
});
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
    cancelled: { $ne: true } }).sort({ readingDate: 1 }).lean();
  const [first, last] = readings;
  if (!last || !first._id.equals(fromReading) || first.value == null || first.isEstimated ||
      first.readingDate >= last.readingDate || (!last.isEstimated && last.value == null)) {
    throw new Error('شروع دوره باید قرائت واقعی و قبل از پایان دوره باشد.');
  }
  if (last.isEstimated && await WaterReading.exists({ subscription: sourceId, cancelled: { $ne: true },
    readingDate: { $gt: first.readingDate, $lte: last.readingDate },
    value: { $type: 'number' } })) throw new Error('آخرین قرائت واقعی پیش از علی‌الحساب را انتخاب کنید.');
  const from = formatJalaliDate(first.readingDate);
  const to = formatJalaliDate(last.readingDate);
  const tariffs = await WaterTariff.find({ effectiveFrom: { $lt: to } }).sort({ effectiveFrom: 1 }).lean();
  const result = waterCost(from, to, last.isEstimated ? last.estimatedConsumption : last.value - first.value, tariffs);
  const services = await Service.find({ code: { $in: ['water', 'water-fee'] }, isActive: true }).lean();
  if (services.length !== 2) throw new Error('خدمات آب و آبونمان را فعال کنید.');
  const serviceId = code => services.find(s => s.code === code)._id;
  return result.lines.flatMap(part => {
    const { tariff, start, end, days, vatRate, usage, fixed, vat } = part;
    const water = { fromReading, toReading, tariff, start, end, days, vatRate, isEstimated: last.isEstimated };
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
