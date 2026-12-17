import mongoose from 'mongoose';
import Contract from './Contract.js';
import { meterStatuses } from './WaterReading.js';
import { readingOrderField, streetField } from './Street.js';
import { normalizeDigits } from '../utils/normalize.js';

const { ObjectId } = mongoose.Schema.Types;
const smart = function () { return this.meterType === 'smart'; };
const average = () => ({ type: Number, min: 0, validate: v => v == null || Number.isFinite(v) });

const schema = new mongoose.Schema({
  billedPeriods: { type: [{ _id: false, start: String, end: String, bill: { type: ObjectId, ref: 'Bill' } }],
    select: false, default: undefined },
  contracts: {
    type: [{ type: ObjectId, ref: 'Contract', required: true }],
    required: true,
    validate: {
      validator: ids => ids.length > 0 && new Set(ids.map(String)).size === ids.length,
      message: 'حداقل یک قرارداد لازم است و قراردادها نباید تکراری باشند.',
    },
  },
  street: streetField(true),
  readingOrder: readingOrderField(),
  branchSize: {
    type: Number, required: true,
    set: value => {
      if (!['string', 'number'].includes(typeof value)) return null;
      const size = normalizeDigits(value).trim().replace('٫', '.');
      return /^\d+(\.\d+)?$/.test(size) ? Number(size) : null;
    },
    validate: value => Number.isFinite(value) && value > 0,
  },
  // An existing branch can be awaiting meter installation.
  meterType: { type: String, enum: ['normal', 'smart'] },
  meterSerialNumber: { type: String, trim: true, required: smart },
  meterInstallationDate: { type: Date, required: smart },
  hasShutoffValve: {
    type: Boolean, default: null, required: smart,
    validate: function (value) { return value == null || smart.call(this); },
  },
  events: [{
    date: { type: Date, required: true },
    description: { type: String, required: true, trim: true },
  }],
  connectionHistory: [{
    status: { type: String, enum: ['connected', 'disconnected'], required: true },
    date: { type: Date, required: true },
    description: { type: String, trim: true },
    createdBy: { type: ObjectId, ref: 'User', required: true },
    createdAt: { type: Date, default: Date.now, required: true },
  }],
  latestMeterStatus: { type: String, enum: meterStatuses },
  latestMeterStatusAt: Date,
  latestReading: { type: Number, min: 0, validate: Number.isSafeInteger },
  latestReadingAt: Date,
  averageDailyConsumption: average(),
  averageDailyConsumption6M: average(),
  averageDailyConsumption12M: average(),
}, { timestamps: true, optimisticConcurrency: true });

// A unique multikey index also protects concurrent registrations.
schema.index({ contracts: 1 }, { unique: true });
schema.index({ street: 1, readingOrder: 1 });

schema.virtual('connectionStatus').get(function () {
  const latest = this.connectionHistory?.reduce((last, entry) =>
    !last || entry.date >= last.date ? entry : last, null);
  return latest?.status ?? null;
});

schema.pre('validate', async function () {
  if (!this.meterType && (this.meterSerialNumber || this.meterInstallationDate)) {
    this.invalidate('meterType', 'نوع کنتور را مشخص کنید.');
  }
  if (!this.isModified('contracts') || !this.contracts?.length || this.contracts.some(id => !id)) return;
  const ids = this.contracts.map(id => id._id);
  if (new Set(ids.map(String)).size !== ids.length) return;
  if (!this.isNew) {
    const previous = await this.constructor.findById(this._id).select('contracts').lean();
    const current = new Set(ids.map(String));
    if (previous?.contracts.some(id => !current.has(String(id)))) {
      this.invalidate('contracts', 'حذف یا انتقال قرارداد از انشعاب مجاز نیست.');
      return;
    }
  }
  const contracts = await Contract.find({ _id: { $in: ids } }).select('user').lean();
  if (contracts.length !== ids.length || new Set(contracts.map(c => String(c.user))).size !== 1) {
    this.invalidate('contracts', 'قراردادها باید موجود و متعلق به یک طرف قرارداد باشند.');
  }
});

export default mongoose.model('WaterSubscription', schema);
