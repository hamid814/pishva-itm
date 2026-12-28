import mongoose from 'mongoose';
import { parseDate } from '../utils/subscriptionFields.js';
import { normalizeDigits } from '../utils/normalize.js';

const money = { type: Number, required: true, min: 0, validate: Number.isSafeInteger };
const day = {
  type: String, required: true, set: v => v == null ? v : normalizeDigits(v).trim(),
  validate: v => !!parseDate(v),
};
const fields = {
  title: { type: String, required: true, trim: true, maxlength: 150 },
  fixedAmount: money,
  ratePerSquareMeter: money,
  effectiveFrom: day,
  effectiveTo: day,
  description: { type: String, trim: true, maxlength: 2000 },
};
export const tariffFields = Object.keys(fields);
const actor = { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true };
const schema = new mongoose.Schema({
  ...fields,
  createdBy: { ...actor, immutable: true },
  history: [{ _id: false, ...fields, by: actor, at: { type: Date, required: true } }],
  deletedAt: { type: Date, default: null },
  days: { type: [Number], select: false },
}, { timestamps: true, optimisticConcurrency: true });

// Use the civil date, independent of DST and the server's UTC offset.
function ordinal(date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
}

// A unique multikey index arbitrates concurrent inserts and edits on standalone MongoDB.
schema.index({ days: 1 }, { unique: true, partialFilterExpression: { deletedAt: null } });
schema.pre('validate', function () {
  const start = parseDate(this.effectiveFrom);
  const end = parseDate(this.effectiveTo);
  if (!start || !end) return;
  const first = ordinal(start);
  const length = ordinal(end) - first + 1;
  // MongoDB's default maximum number of index keys generated per document.
  if (length < 1 || length > 100000) {
    this.invalidate('effectiveTo', 'بازه اعتبار باید بین ۱ تا ۱۰۰٬۰۰۰ روز باشد.');
    return;
  }
  this.days = Array.from({ length }, (_, i) => first + i);
});

export default mongoose.model('ChargeTariff', schema);
