import mongoose from 'mongoose';
import { isValidJalaliDate } from '../utils/date.js';
import { normalizeDigits } from '../utils/normalize.js';

export function parseContractNumber(value) {
  if (!['string', 'number'].includes(typeof value)) return null;
  const digits = normalizeDigits(value).trim();
  const number = Number(digits);
  return /^\d+$/.test(digits) && Number.isSafeInteger(number) && number > 0
    ? number : null;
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
    type: Number, required: true, min: 0.01,
    validate: [Number.isFinite, 'مساحت معتبر نیست.'],
  },
  businessType: { type: String, trim: true },
  address: { type: String, trim: true },
  plateNumber: { type: String, trim: true },
  contractStartDate: {
    type: String,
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
  isPrimary: { type: Boolean, required: true, default: false },
  ...contractFields,
}, { timestamps: true, optimisticConcurrency: true });

schema.index({ contractNumber: 1 }, { unique: true });
schema.index({ user: 1, contractNumber: 1 });
schema.index({ user: 1 }, { unique: true, partialFilterExpression: { isPrimary: true } });

export default mongoose.model('Contract', schema);
