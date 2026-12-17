import mongoose from 'mongoose';
import { normalizeDigits } from '../utils/normalize.js';
import { parseDate, visitDate } from '../utils/subscriptionFields.js';

const ref = model => ({ type: mongoose.Schema.Types.ObjectId, ref: model, required: true });
const amount = { type: Number, min: 1, required: true, validate: Number.isSafeInteger };
const text = { type: String, trim: true, required: true };
const cheque = new mongoose.Schema({
  number: text, amount,
  status: { type: String, enum: ['received', 'cleared', 'returned'], default: 'received' },
  clearance: new mongoose.Schema({
    account: ref('BankAccount'), bank: text, title: text, accountNumber: text,
    date: { ...text, set: normalizeDigits, validate: v => !!visitDate(v) },
  }, { _id: false }),
  resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  resolvedAt: Date, reason: String,
  dueOn: { ...text, set: normalizeDigits, validate: v => !!parseDate(v) },
});
const allocation = new mongoose.Schema({
  bill: ref('Bill'), line: { type: mongoose.Schema.Types.ObjectId, required: true },
  number: text, service: text, amount, version: Number,
}, { _id: false });
const operation = new mongoose.Schema({
  chequeId: mongoose.Schema.Types.ObjectId, reason: String,
  rows: [allocation], reverse: Boolean, by: ref('User'), at: Date, mode: String,
});
const schema = new mongoose.Schema({
  requestId: { ...text, immutable: true, match: /^[a-f0-9-]{36}$/i },
  contractor: ref('User'), bill: ref('Bill'), createdBy: ref('User'),
  account: ref('BankAccount'),
  destination: { bank: text, title: text, accountNumber: text },
  method: { ...text, enum: ['pos', 'transfer', 'gateway', 'cheque'] },
  tracking: text, amount,
  receivedOn: { ...text, set: normalizeDigits, validate: v => !!visitDate(v) },
  cheques: [cheque],
  allocations: [allocation],
  operation,
  allocationHistory: [operation],
  requiresManager: { type: Boolean, required: true, immutable: true },
  receiptPhoto: { type: Buffer, select: false },
  submittedByContractor: Boolean,
  review: { by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, at: Date, reason: String },
  status: { ...text, enum: ['review', 'rejected', 'pending', 'approved', 'cancelled'] },
  approval: { by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, at: Date },
  cancellation: { by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, at: Date, reason: String },
}, { timestamps: true, optimisticConcurrency: true });

schema.index({ createdBy: 1, requestId: 1 }, { unique: true });
schema.index({ bill: 1, createdAt: -1 });
schema.index({ contractor: 1, status: 1 });

schema.pre('validate', function () {
  const rows = this.cheques ?? [];
  if (this.method === 'cheque' ? !rows.length || rows.reduce((sum, c) => sum + c.amount, 0) !== this.amount : rows.length) {
    this.invalidate('cheques', 'مجموع چک‌ها باید برابر مبلغ پرداخت باشد.');
  }
});

export default mongoose.model('Payment', schema);
