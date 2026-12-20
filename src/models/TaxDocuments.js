import mongoose from 'mongoose';

const ref = model => ({ type: mongoose.Schema.Types.ObjectId, ref: model, required: true });
const companyId = { type: String, required: true, match: /^\d{11}$/ };
const fields = {
  service: ref('Service'), sstid: { type: String, required: true, match: /^\d{13}$/ },
  mu: { type: String, match: /^\d{0,8}$/ },
  basisPoints: { type: Number, min: 0, max: 10000, required: true, validate: Number.isInteger },
};
const product = new mongoose.Schema({
  companyId, ...fields, active: { type: Boolean, required: true }, updatedBy: ref('User'),
}, { timestamps: true });
product.index({ companyId: 1, service: 1 }, { unique: true });

const line = new mongoose.Schema({ ...fields, title: String, unit: String, quantity: Number,
  rate: Number, amount: Number, tax: Number, total: Number, rounding: Boolean }, { _id: false });
const invoice = new mongoose.Schema({
  companyId, bill: ref('Bill'), number: String, issuedOn: String, contractor: ref('User'),
  buyer: String, buyerId: String, lines: { type: [line], validate: rows => rows.length > 0 },
  subtotal: Number, tax: Number, total: Number, createdBy: ref('User'),
  sentViaSepidar: { type: Boolean, default: false },
  sepidarChanges: { type: [new mongoose.Schema({
    marked: Boolean, by: ref('User'), at: Date,
  }, { _id: false })], select: false, default: undefined },
  status: { type: String, enum: ['draft'], default: 'draft' },
}, { timestamps: true });
invoice.index({ companyId: 1, bill: 1 }, { unique: true });
invoice.index({ companyId: 1, createdAt: -1 });

const submission = new mongoose.Schema({
  companyId, invoice: ref('TaxInvoice'), actor: ref('User'), uid: { type: String, required: true },
  reference: String, errorCode: String,
  memory: { type: String, match: /^[A-Z0-9]{6}$/ },
  startedAt: Number, revision: { type: Number, min: 0, default: 0 },
  events: { type: [new mongoose.Schema({
    at: Date, status: String, reference: String, errorCode: String,
  }, { _id: false })], select: false, default: undefined },
  status: { type: String, required: true, enum: ['pending','accepted','rejected','unknown'] },
}, { timestamps: true });
submission.index({ companyId: 1, invoice: 1, createdAt: -1 });

export const TaxProduct = mongoose.model('TaxProduct', product);
export const TaxInvoice = mongoose.model('TaxInvoice', invoice);
// Guard new attempts only. Keep existing submission history readable.
submission.pre('validate', async function () {
  if (this.isNew && this.invoice && this.companyId &&
      !await TaxInvoice.exists({ _id: this.invoice, companyId: this.companyId, sentViaSepidar: { $ne: true } })) {
    this.invalidate('invoice', 'صورتحساب نامعتبر است یا از سپیدار ارسال شده است.');
  }
});
export const TaxSubmission = mongoose.model('TaxSubmission', submission);
