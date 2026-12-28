import mongoose from 'mongoose';
import { parseDate } from '../utils/subscriptionFields.js';
import { roundingUnits } from './SystemSettings.js';

const ref = model => ({ type: mongoose.Schema.Types.ObjectId, ref: model, required: true });
const date = { type: String, required: true, validate: value => !!parseDate(value) };
const amount = { type: Number, min: 0, required: true, validate: Number.isSafeInteger };
const method = { type: String, required: true, enum: ['monthly', 'daily'] };
export const batchStates = ['draft', 'issuing', 'partial', 'completed'];
const schema = new mongoose.Schema({
  title: { type: String, trim: true, required: true, maxlength: 150 },
  status: { type: String, enum: batchStates, default: 'draft' },
  createdBy: ref('User'), dueOn: date,
  requestId: { type: String, required: true, maxlength: 128 },
  requestHash: { type: String, required: true },
  runs: [{ _id: false, key: String, hash: String, by: ref('User'), at: Date }],
  attempts: { type: Number, default: 0 },
  busyUntil: Date, deletedAt: Date, deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  failures: [{ _id: false, contractId: mongoose.Schema.Types.ObjectId, billId: mongoose.Schema.Types.ObjectId,
    start: String, end: String, code: String, message: String }],
  counts: { issued: Number, drafts: Number, errors: Number, amount: Number, total: Number,
    issuedTotal: Number, draftTotal: Number, cancelled: Number },
}, { timestamps: true, optimisticConcurrency: true, discriminatorKey: 'type' });
schema.index({ createdBy: 1, requestId: 1 }, { unique: true });
schema.index({ status: 1, createdAt: -1 });
const BillBatch = mongoose.model('BillBatch', schema);

export const ChargeBillBatch = BillBatch.discriminator('ChargeBillBatch', new mongoose.Schema({
  contractIds: { type: [ref('Contract')], validate: ids => ids.length && new Set(ids.map(String)).size === ids.length },
  periodStart: date, periodEnd: { ...date, validate(value) { return !!parseDate(value) && value >= this.periodStart; } },
  calculationMethod: method, roundingUnit: { type: Number, enum: roundingUnits, required: true },
  defaultMethod: method, dueDays: Number, previewOn: date, fingerprint: { type: String, required: true },
  selectedKeys: { type: [String], default: undefined },
}), 'charge');

export const WaterBillBatch = BillBatch.discriminator('WaterBillBatch', new mongoose.Schema({
  subscriptionIds: { type: [ref('WaterSubscription')], validate: ids => ids.length > 0 },
  minDays: amount, minAmount: amount,
}), 'water');

export default BillBatch;
