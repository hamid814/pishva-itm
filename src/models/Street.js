import mongoose from 'mongoose';
import { normalizeDigits } from '../utils/normalize.js';

export function readingOrderField() {
  return {
    type: Number, required: true, min: 1, validate: Number.isSafeInteger,
    set: value => {
      if (!['number', 'string'].includes(typeof value)) return null;
      const digits = normalizeDigits(value).trim();
      return /^\d+$/.test(digits) ? Number(digits) : null;
    },
  };
}

export function streetField(required = false) {
  return {
    type: mongoose.Schema.Types.ObjectId, ref: 'Street', required,
    validate: {
      validator: async id => id == null || Boolean(await Street.exists({ _id: id })),
      message: 'خیابان انتخاب‌شده وجود ندارد.',
    },
  };
}

const schema = new mongoose.Schema({
  name: {
    type: String, required: true, unique: true,
    set: value => typeof value === 'string'
      ? normalizeDigits(value).trim().replace(/\s+/g, ' ').replaceAll('ي', 'ی').replaceAll('ك', 'ک')
      : null,
  },
  readingOrder: readingOrderField(),
}, { timestamps: true });

const Street = mongoose.model('Street', schema);
export default Street;
