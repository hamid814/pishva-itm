import mongoose from 'mongoose';
import { normalizeDigits } from '../utils/normalize.js';

const compact = value => normalizeDigits(value).replace(/[\s-]/g, '');
const actor = { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true };
const schema = new mongoose.Schema({
  title: { type: String, trim: true, required: true, maxlength: 100 },
  bank: { type: String, trim: true, required: true, maxlength: 80 },
  accountNumber: { type: String, required: true, set: compact, match: /^[0-9]{1,40}$/ },
  cardNumber: { type: String, set: value => compact(value) || undefined, match: /^\d{16}$/ },
  iban: {
    type: String,
    set(value) {
      const digits = compact(value).toUpperCase();
      return digits ? 'IR' + digits.replace(/^IR/, '') : undefined;
    },
    validate(value) {
      if (!/^IR\d{24}$/.test(value)) return false;
      return BigInt(value.slice(4) + '1827' + value.slice(2, 4)) % 97n === 1n;
    },
  },
  isActive: { type: Boolean, default: true, required: true },
  createdBy: actor,
  updatedBy: actor,
}, { timestamps: true, optimisticConcurrency: true });

schema.index({ bank: 1, accountNumber: 1 }, { unique: true });
schema.index({ iban: 1 }, { unique: true, sparse: true });

export default mongoose.model('BankAccount', schema);
