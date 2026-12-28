import mongoose from 'mongoose';
import { addJalaliDate, isValidJalaliDate } from '../utils/date.js';
import { normalizeDigits } from '../utils/normalize.js';
import { streetField } from './Street.js';

export function parseContractNumber(value) {
  if (!['string', 'number'].includes(typeof value)) return null;
  const digits = normalizeDigits(value).trim();
  const number = Number(digits);
  return /^\d+$/.test(digits) && Number.isSafeInteger(number) && number > 0
    ? number : null;
}

export function parseArea(value) {
  if (!['string', 'number'].includes(typeof value)) return null;
  const text = normalizeDigits(value).trim().replace('٫', '.').replaceAll('٬', ',');
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{0,2})?$/.test(text)) return null;
  const area = Number(text.replaceAll(',', ''));
  return Number.isFinite(area) && area >= 0.01 ? area : null;
}

const debt = () => ({
  type: Number, default: 0,
  validate: [Number.isSafeInteger, 'مبلغ باید عدد صحیح به ریال باشد.'],
});

export const contractFields = {
  contractNumber: {
    type: Number, immutable: true, set: parseContractNumber,
    required: [true, 'شماره قرارداد باید عدد صحیح مثبت باشد.'],
  },
  area: {
    type: Number, set: parseArea, min: 0.01,
    required: [true, 'مساحت باید حداقل ۰٫۰۱ متر مربع و حداکثر دو رقم اعشار داشته باشد.'],
    validate: [Number.isFinite, 'مساحت معتبر نیست.'],
  },
  businessType: { type: String, trim: true },
  address: { type: String, trim: true },
  landline: { type:String, trim:true, match:/^0\d{10}$/ },
  street: streetField(),
  plateNumber: { type: String, trim: true },
  contractStartDate: {
    type: String,
    set: value => value == null ? value : normalizeDigits(value).trim(),
    validate: [v => !v || isValidJalaliDate(v), 'تاریخ شروع قرارداد معتبر نیست.'],
  },
  contractEndDate: {
    type: String,
    set: value => value == null || value === '' ? null : normalizeDigits(value).trim(),
    validate: [v => v == null || isValidJalaliDate(v), 'تاریخ خاتمه معتبر نیست.'],
  },
  waterBranchSize: { type: Number, min: 0, default: 0 },
  latestWaterCounterState: String,
  latestWaterReading: { type: Number, min: 0 },
  latestWaterReadingAt: Date,
  calculatedChargeDebt: debt(),
  calculatedWaterBillDebt: debt(),
  hasExitPermit: { type: Boolean, default: true },
  temporaryExitPermit: String,
};

const ownerRef = { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true };
const ownership = new mongoose.Schema({
  owner: ownerRef,
  startDate: { type: String, required: true, validate: isValidJalaliDate },
  endDate: { type: String, default: null, validate: v => v == null || isValidJalaliDate(v) },
  registeredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  registeredAt: { type: Date, default: Date.now, required: true },
});

const schema = new mongoose.Schema({
  user: { ...ownerRef, immutable: function () { return !this.$locals?.transfer; } },
  ownershipHistory: [ownership],
  waterReviewRequired: Boolean,
  ...contractFields,
}, { timestamps: true, optimisticConcurrency: true });

// Contract end is inclusive. Ownership intervals are [startDate, endDate).
schema.pre('validate', function () {
  const history = this.ownershipHistory;
  const start = this.contractStartDate;
  if (this.contractEndDate && start && this.contractEndDate < start) {
    this.invalidate('contractEndDate', 'خاتمه قبل از شروع قرارداد است.');
  }
  if (!this.isNew && !this.$locals.transfer && !this.$locals.initialized &&
      (this.isModified('user') || this.isModified('ownershipHistory'))) {
    this.invalidate('ownershipHistory', 'تغییر مالک فقط از مسیر انتقال مجاز است.');
    return;
  }
  if (!history.length && start && (this.isNew || this.isModified('contractStartDate'))) {
    history.push({ owner: this.user, startDate: start, registeredBy: this.$locals.actor });
    this.$locals.initialized = true;
  }
  if (!history.length) return; // No inferred history on legacy records.
  const last = history.at(-1);
  if (history[0].startDate !== start || last.endDate != null ||
      !last.owner?.equals(this.user) || (this.contractEndDate && last.startDate > this.contractEndDate) ||
      history.some((row, i) => i > 0 && (history[i-1].endDate !== row.startDate ||
        history[i-1].startDate >= row.startDate || row.owner?.equals(history[i-1].owner)))) {
    this.invalidate('ownershipHistory', 'بازه‌های مالکیت با قرارداد سازگار نیستند.');
  }
});

schema.methods.ownerOn = function (date) {
  if (!isValidJalaliDate(date) || (this.contractEndDate &&
      date >= addJalaliDate(this.contractEndDate, 1))) return null;
  return this.ownershipHistory.find(row => row.startDate <= date &&
    (!row.endDate || date < row.endDate))?.owner ?? null;
};

schema.methods.transferTo = function (owner, date, actor, water) {
  const last = this.ownershipHistory.at(-1);
  if (!last || !actor || !owner || last.owner.equals(owner) || date <= last.startDate ||
      !this.ownerOn(date)?.equals(this.user)) return false;
  this.$locals.transfer = true;
  last.endDate = date;
  this.ownershipHistory.push({ owner, startDate: date, registeredBy: actor });
  this.user = owner;
  if (water) this.waterReviewRequired = true;
  return true;
};

schema.post('save', function () {
  delete this.$locals.transfer;
  delete this.$locals.initialized;
});

schema.index({ contractNumber: 1 }, { unique: true });
schema.index({ user: 1, contractNumber: 1 });

export const DeletedContract = mongoose.model('DeletedContract', new mongoose.Schema({
  contract: { type: mongoose.Schema.Types.Mixed, required: true },
  deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  deletedAt: { type: Date, default: Date.now },
  embedded: Boolean,
}));

export default mongoose.model('Contract', schema);
