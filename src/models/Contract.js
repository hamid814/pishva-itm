import mongoose from 'mongoose';
import { isValidJalaliDate } from '../utils/date.js';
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
  waterBranchSize: { type: Number, min: 0, default: 0 },
  latestWaterCounterState: String,
  latestWaterReading: { type: Number, min: 0 },
  latestWaterReadingAt: Date,
  calculatedChargeDebt: debt(),
  calculatedWaterBillDebt: debt(),
  hasExitPermit: { type: Boolean, default: true },
  temporaryExitPermit: String,
};

const schema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  ...contractFields,
}, { timestamps: true, optimisticConcurrency: true });

schema.index({ contractNumber: 1 }, { unique: true });
schema.index({ user: 1, contractNumber: 1 });

export const DeletedContract = mongoose.model('DeletedContract', new mongoose.Schema({
  contract: { type: mongoose.Schema.Types.Mixed, required: true },
  deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  deletedAt: { type: Date, default: Date.now },
  embedded: Boolean,
}));

export default mongoose.model('Contract', schema);
