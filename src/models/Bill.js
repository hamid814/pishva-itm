import mongoose from 'mongoose';
import { parseDate } from '../utils/subscriptionFields.js';
import { normalizeDigits } from '../utils/normalize.js';
import Service, { sourceTypes } from './Service.js';
import Contract from './Contract.js';
import WaterSubscription from './WaterSubscription.js';
import WaterReading from './WaterReading.js';
import WaterTariff from './WaterTariff.js';
import { validateChargeLines, chargeSnapshot } from './billCharge.js';
import { formatJalaliDate, parseJalaliDate } from '../utils/date.js';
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
  rate: { type: Number, required: true, min: 0, validate(value) {
    return this.charge ? Number.isFinite(value) : Number.isSafeInteger(value);
  } },
  charge: chargeSnapshot, discount: money(0),
  amount: money(), tax: money(0), deduction: money(0), deductedTax: money(0), total: signedMoney(), paid: money(0),
  water,
});

const BillCounter = mongoose.model('BillCounter', new mongoose.Schema({
  _id: String, sequence: Number,
}, { versionKey: false }));

function isFinal() { return this.status !== 'draft'; }

const schema = new mongoose.Schema({
  number: { type: String, trim: true, required() {
    return !this.isNew && this.$locals.originalStatus !== 'draft' && this.status !== 'draft';
  } },
  candidateKey: String, sourceHash: String,
  chargeDays: { type: [String], default: undefined, select: false },
  batch: { type: mongoose.Schema.Types.ObjectId, ref: 'BillBatch' },
  createdBy: { ...ref('User'), required() { return this.status === 'draft'; }, immutable: true },
  discarded: new mongoose.Schema({ by: ref('User'), at: { type: Date, required: true } }, { _id: false }),
  issueClaim: new mongoose.Schema({ at: Date, issuedOn: date, issuedBy: ref('User') }, { _id: false }),
  contractor: ref('User'),
  issuedBy: { ...ref('User'), required: isFinal },
  issuance: { type: String, enum: ['manual', 'smart'], default: 'manual' },
  issuedOn: { ...date, required: isFinal }, dueOn: { ...date, required: isFinal },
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

schema.index({ number: 1 }, { name: 'issued_number_unique', unique: true,
  partialFilterExpression: { number: { $type: 'string', $gt: '' } } });
schema.index({ batch: 1, candidateKey: 1 }, { unique: true,
  partialFilterExpression: { candidateKey: { $type: 'string' } } });
schema.index({ chargeDays: 1 }, { unique: true, partialFilterExpression: { chargeDays: { $exists: true } } });
schema.index({ contractor: 1, status: 1, dueOn: 1 });
schema.index({ 'lines.sourceId': 1, status: 1 });

schema.pre(['find', 'findOne', 'countDocuments', 'distinct'], function () {
  this.where({ discarded: null });
});

schema.pre(['insertMany', 'bulkWrite', 'deleteMany', 'findOneAndDelete'], function () {
  throw new Error('عملیات مستقیم روی قبوض مجاز نیست.');
});
schema.pre('deleteOne', { query: true, document: true }, function () {
  throw new Error('حذف مستقیم قبض مجاز نیست.');
});

// Ordinary query writes are limited to the existing versioned payment and settlement paths.
schema.pre(['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace'], function () {
  const update = this.getUpdate();
  const filter = this.getFilter();
  const allocation = update.$push?.paymentOperations && Number.isInteger(filter.__v) &&
    String(update.$push.paymentOperations) === String(filter.paymentOperations?.$ne);
  const allowed = {
    $inc: /^__v$/, $unset: /^settledBy$/, $push: /^paymentOperations$/,
    $set: allocation ? /^(updatedAt|paid|status|lines\.\d+\.paid)$/ : /^(updatedAt|settledBy)$/,
    $setOnInsert: /^createdAt$/,
  };
  if (this.op !== 'updateOne' || this.getOptions().upsert || !filter._id || update.$inc?.__v !== 1 ||
      (update.$set?.status && !['issued', 'partial', 'paid'].includes(update.$set.status)) ||
      Object.entries(update).some(([op, fields]) => !allowed[op] ||
        Object.keys(fields).some(key => !allowed[op].test(key)))) {
    throw new Error('ویرایش مستقیم قبض مجاز نیست.');
  }
  this.and([{ status: { $in: ['issued', 'partial', 'paid'] } }]);
});

// Resolve references once, before issue. Later payments must retain the original service labels.
async function resolveSources(bill) {
  const sources = bill.lines.map(l => l.sourceId);
  const query = Service.find({ _id: { $in: bill.lines.map(l => l.service) }, isActive: true });
  if (bill.$session()) query.session(bill.$session());
  const services = await query.lean();
  const charge = services.some(s => ['charge-fixed', 'charge-variable'].includes(s.code));
  if (charge) return validateChargeLines(bill, services);
  if (bill.lines.some(item => item.charge)) throw new Error('اطلاعات شارژ برای خدمت نامرتبط مجاز نیست.');
  const subscriptions = await WaterSubscription.find({ _id: { $in: sources } }).select('contracts').lean();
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
  const waterIds = bill.lines.filter(line => line.water).flatMap(line => line.contracts);
  const count = await Contract.countDocuments({ _id: { $in: [...ids] }, user: bill.contractor,
    ...(waterIds.length && { $nor: [{ _id: { $in: waterIds }, waterReviewRequired: true }] }),
  });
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
  const original = this.$locals.originalStatus;
  if (this.status === 'draft' && (this.number !== undefined || this.issuedOn !== undefined ||
      this.issuedBy !== undefined || this.settledBy || this.discarded)) {
    this.invalidate('status', 'پیش‌نویس شماره یا اطلاعات صدور قطعی ندارد.');
  }
  if (original === 'draft' && this.status !== 'draft' && !this.$locals.issuing) {
    throw new Error('صدور پیش‌نویس فقط از مسیر مجاز انجام می‌شود.');
  }
  if (this.isNew && !['draft', 'issued'].includes(this.status) &&
      !(this.status === 'paid' && this.settlementOf && this.total === 0)) {
    this.invalidate('status', 'وضعیت اولیه قبض معتبر نیست.');
  }
  if (this.dueOn < this.issuedOn) this.invalidate('dueOn', 'سررسید قبل از صدور است.');
  if (this.isNew || this.status === 'draft' || this.$locals.originalStatus === 'draft') await resolveSources(this);
  if (this.isNew && this.status !== 'draft' && this.lines.some(l => l.charge)) {
    this.invalidate('status', 'شارژ باید ابتدا به صورت پیش‌نویس ذخیره شود.');
  }
  let subtotal = 0, tax = 0, paid = 0;
  for (const item of this.lines) {
    if (item.discount > item.amount || (!item.charge && item.discount)) {
      item.invalidate('discount', 'تخفیف ردیف معتبر نیست.');
    }
    item.total = item.amount - item.discount + item.tax - item.deduction - item.deductedTax;
    if (item.paid > Math.max(0, item.total)) item.invalidate('paid', 'مبلغ پرداختی بیشتر از مبلغ ردیف است.');
    subtotal += item.amount - item.discount - item.deduction;
    tax += item.tax - item.deductedTax;
    paid += item.paid;
  }
  Object.assign(this, { subtotal, tax, paid, total: subtotal + tax });
  if (this.total <= 0 && this.lines.some(l => l.charge || l.discount)) {
    this.invalidate('total', 'معافیت کامل یا مبلغ صفر مجاز نیست.');
  }
  if ((this.isNew || original === 'draft') && paid) this.invalidate('paid', 'پرداخت قبل از صدور مجاز نیست.');
  if (paid > Math.max(0, this.total)) this.invalidate('paid', 'پرداخت از مانده تسویه بیشتر است.');
  if ((this.status === 'cancelled') !== !!this.cancellation) this.invalidate('status', 'مشخصات ابطال را بررسی کنید.');
  if (['draft', 'cancelled'].includes(this.status)) {
    if (paid) this.invalidate('paid', 'ابتدا تخصیص پرداخت را برگردانید.');
  } else {
    const status = paid === this.total ? 'paid' : paid ? 'partial' : 'issued';
    if (original && original !== 'draft' && this.isModified('status') && this.status !== status) {
      this.invalidate('status', 'وضعیت قبض با پرداخت‌های آن سازگار نیست.');
    }
    this.status = status;
  }
});

function track(bill) {
  bill.$locals.originalStatus = bill.status;
  bill.$locals.discarded = !!bill.discarded;
}
schema.post('init', track);
schema.post('save', track);

// Standalone recovery: revoke only the expired claim we observed. Its final
// compare-and-set can no longer succeed. Keep the pending counter for a retry.
schema.statics.recoverChargeClaims = async function (contractIds) {
  const expired = await this.find({ status: 'draft', 'lines.sourceId': { $in: contractIds },
    'lines.charge': { $exists: true }, 'issueClaim.at': { $lt: new Date(Date.now() - 60000) } })
    .select('issueClaim __v').lean();
  for (const row of expired) {
    await this.collection.updateOne({ _id: row._id, __v: row.__v, status: 'draft',
      'issueClaim.at': row.issueClaim.at }, { $unset: { issueClaim: 1, chargeDays: 1 } });
  }
};

// Claim a validated version before allocating. A retry after interruption reuses
// the same counter entry, even if the previous write acknowledgement was lost.
schema.statics.issueDraft = async function (id, { version, issuedBy, issuedOn, session = null }) {
  const bill = await this.findById(id).session(session);
  if (!bill) throw new Error('پیش‌نویس پیدا نشد.');
  if (bill.status !== 'draft') {
    if (bill.createdBy && bill.number && bill.status !== 'cancelled' &&
        bill.issuedOn === normalizeDigits(issuedOn) && bill.issuedBy.equals(issuedBy)) return bill;
    throw new Error('قبض قابل صدور نیست.');
  }
  if (!bill.createdBy || bill.__v !== version || bill.number || bill.lines.some(l => l.water) ||
      (bill.issueClaim && (bill.issueClaim.issuedOn !== normalizeDigits(issuedOn) ||
        !bill.issueClaim.issuedBy.equals(issuedBy)))) {
    throw new Error('نسخه یا مسیر صدور پیش‌نویس معتبر نیست.');
  }
  bill.$locals.issuing = true;
  bill.set({ status: 'issued', issuedBy, issuedOn });
  await bill.validate();
  const filter = { _id: bill._id, __v: version, status: 'draft', discarded: null };
  const at = new Date();
  // A single atomic write reserves every day before allocating a number.
  const reservation = {};
  if (bill.lines[0].charge) {
    const first = bill.lines[0];
    const day = parseJalaliDate(first.charge.start).utc(true).valueOf() / 86400000;
    const length = bill.lines.reduce((n, l) => n + (l.serviceCode === 'charge-fixed' ? l.charge.days : 0), 0);
    if (!length || length > 100000) throw new RangeError('بازه رزرو شارژ معتبر نیست.');
    reservation.chargeDays = Array.from({ length }, (_, i) => first.sourceId + '/' + (day + i));
  }
  const claim = await this.collection.updateOne({ ...filter, $or: [
    { issueClaim: null }, { 'issueClaim.at': { $lt: new Date(at.getTime() - 60000) } },
  ] }, { $set: { ...reservation, issueClaim: { at, issuedBy: bill.issuedBy, issuedOn: bill.issuedOn } } }, { session });
  if (!claim.matchedCount) throw new Error('پیش‌نویس تغییر کرده یا در حال صدور است.');
  const year = bill.issuedOn.slice(0, 4);
  const key = 'pending.' + bill.id;
  const sequence = { $ifNull: ['$' + key, { $add: [{ $ifNull: ['$sequence', 0] }, 1] }] };
  const counter = await BillCounter.collection.findOneAndUpdate({ _id: year }, [
    { $set: { [key]: sequence, sequence: { $max: ['$sequence', sequence] } } },
  ], { session, upsert: true, returnDocument: 'after', projection: { [key]: 1 } });
  const number = year + '-' + String(counter.pending[bill.id]).padStart(5, '0');
  const issued = await this.collection.updateOne({ ...filter, 'issueClaim.at': at }, {
    $set: { status: bill.status, issuedBy: bill.issuedBy, issuedOn: bill.issuedOn, number, updatedAt: new Date() },
    $unset: { issueClaim: 1 }, $inc: { __v: 1 },
  }, { session });
  if (!issued.matchedCount) throw new Error('صدور هم‌زمان است. وضعیت قبض را بررسی کنید.');
  await BillCounter.collection.updateOne({ _id: year }, { $unset: { [key]: 1 } }, { session });
  return this.findById(id).session(session);
};
// Previews validate without saving. Reserve a number only after validation succeeds.
schema.pre('save', async function () {
  if (this.isModified('chargeDays')) throw new Error('تغییر مستقیم رزرو مجاز نیست.');
  if (this.$locals.discarded) throw new Error('پیش‌نویس حذف شده است.');
  if (this.status === 'draft') {
    if (this.issueClaim || this.isModified('issueClaim')) throw new Error('پیش‌نویس در حال صدور است.');
    this.$where = { issueClaim: null, discarded: null };
    return;
  }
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
  if (this.status === 'cancelled' && this.lines[0]?.charge) {
    this.chargeDays = undefined;
    this.markModified('chargeDays');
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
