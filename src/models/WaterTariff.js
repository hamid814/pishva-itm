import mongoose from 'mongoose';
import { parseDate } from '../utils/subscriptionFields.js';

const rate = (required = false) => ({
  type: Number, required, min: 0, default: required ? undefined : null,
  validate: n => n == null || Number.isSafeInteger(n),
});

const schema = new mongoose.Schema({
  title: { type: String, trim: true, required: true, maxlength: 120 },
  // Canonical padded Jalali dates sort chronologically without a timezone conversion.
  effectiveFrom: { type: String, required: true, unique: true, validate: s => !!parseDate(s) },
  waterRate: rate(true),
  monthlyFixedFee: rate(true),
  vatRate: { type: Number, required: true, min: 0, max: 100 },
  excessWaterRate: rate(),
  sewageRate: rate(),
  excessSewageRate: rate(),
  description: { type: String, trim: true, maxlength: 1000 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

export default mongoose.model('WaterTariff', schema);
