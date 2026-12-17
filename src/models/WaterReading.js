import mongoose from 'mongoose';
import { normalizeDigits } from '../utils/normalize.js';

export const meterStatuses = ['normal', 'damaged', 'unread', 'inaccessible', 'missing', 'illegal-connection'];

function volume(value) {
  if (value == null) return null;
  const digits = normalizeDigits(value).trim();
  return ['string', 'number'].includes(typeof value) && /^\d+$/.test(digits) ? Number(digits) : NaN;
}

const schema = new mongoose.Schema({
  cancelled: Boolean,
  activeBill: { type: mongoose.Schema.Types.ObjectId, ref: 'Bill' },
  adjacentBill: { type: mongoose.Schema.Types.ObjectId, ref: 'Bill' },
  changes: { type: [{
    _id: false, action: String, reason: String, at: Date,
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    before: mongoose.Schema.Types.Mixed, after: mongoose.Schema.Types.Mixed,
  }], default: undefined },
  archivedReviews: { type: [mongoose.Schema.Types.Mixed], select: false, default: undefined },
  syncKey: { type: String, unique: true, sparse: true, select: false },
  syncHash: { type: String, select: false },
  syncComplete: { type: Boolean, select: false },
  subscription: { type: mongoose.Schema.Types.ObjectId, ref: 'WaterSubscription', required: true, immutable: true },
  readingDate: { type: Date, required: true },
  status: { type: String, enum: meterStatuses, required: true },
  value: { type: Number, set: volume, min: 0, validate: v => v == null || Number.isSafeInteger(v) },
  isEstimated: { type: Boolean, default: false, required: true },
  estimatedConsumption: { type: Number, set: volume, min: 0, validate: v => v == null || Number.isSafeInteger(v) },
  description: { type: String, trim: true },
  photo: { type: Buffer, select: false },
  hasPhoto: { type: Boolean, default: false },
  review: new mongoose.Schema({
    decision: { type: String, enum: ['confirmed', 'dismissed'], required: true },
    note: { type: String, trim: true, maxlength: 1000 },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reviewedAt: { type: Date, required: true },
  }, { _id: false }),
  assessment: new mongoose.Schema({
    days: Number,
    consumption: Number,
    daily: Number,
    threshold: Number,
    baseline: {
      averageDailyConsumption: Number,
      averageDailyConsumption6M: Number,
      averageDailyConsumption12M: Number,
    },
    alerts: [{ _id: false, key: String, deviation: Number }],
  }, { _id: false }),
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
}, { timestamps: true, optimisticConcurrency: true });

schema.pre('validate', function () {
  if (this.isEstimated) {
    if (this.status !== 'damaged' || this.value != null || this.estimatedConsumption == null || !this.description) {
      this.invalidate('estimatedConsumption', 'مصرف علی‌الحساب به حجم مصرف و توضیح خرابی یا تعویض نیاز دارد.');
    }
  } else if (this.estimatedConsumption != null) {
    this.invalidate('estimatedConsumption', 'حجم علی‌الحساب فقط در ثبت علی‌الحساب مجاز است.');
  }
  if (this.status === 'normal' && this.value == null) this.invalidate('value', 'عدد کنتور را وارد کنید.');
  if (!['normal', 'damaged'].includes(this.status) && this.value != null) {
    this.invalidate('value', 'برای بازدید بدون قرائت عدد کنتور وارد نکنید.');
  }
});

schema.index({ subscription: 1, readingDate: -1, _id: -1 });
schema.index({ readingDate: -1, _id: -1 }, {
  partialFilterExpression: { $or: [{ 'assessment.alerts.0': { $exists: true } }, { 'assessment.consumption': 0 }] },
});
schema.index({ subscription: 1, readingDate: 1 }, {
  unique: true, partialFilterExpression: { value: { $type: 'number' } },
});
schema.index({ subscription: 1, readingDate: 1, isEstimated: 1 }, {
  unique: true, partialFilterExpression: { isEstimated: true },
});

export default mongoose.model('WaterReading', schema);
