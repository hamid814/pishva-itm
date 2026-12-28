import mongoose from 'mongoose';
import Role from './Role.js';
import Contract from './Contract.js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { normalizeDigits } from '../utils/normalize.js';

import {
  normalizeNationalId,
  isValidNaturalId,
  isValidLegalId,
} from '../utils/iranianId.js';

const normalizePhoneNumber = (phoneNumber) => {
  if (!phoneNumber) return phoneNumber;

  let phone = normalizeDigits(phoneNumber).trim();

  // حذف فاصله، خط تیره و کاراکترهای اضافی
  phone = phone.replace(/\D/g, '');

  // تبدیل پیش‌شماره بین‌المللی ایران
  if (phone.startsWith('0098')) {
    phone = '0' + phone.slice(4);
  } else if (phone.startsWith('98')) {
    phone = '0' + phone.slice(2);
  }

  return phone;
};

const UserSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'please enter a name'],
    trim: true,
  },
  otherNames: {
    type: String,
    trim: true,
  },
  phoneNumber: {
    type: String,
    required: [true, 'Please enter a phone number'],
    unique: true,
    set: normalizePhoneNumber,
    validate: {
      validator: (value) => /^09\d{9}$/.test(value),
      message: 'Please enter a valid Iranian mobile number',
    },
  },
  naturalOrLegal: {
    type: String,
    enum: ['natural', 'legal'],
    required: true,
  },
  economicCode: {
    type: String, set: value => normalizeDigits(value).trim(),
    validate: {
      validator(value) {
        return !value || (this.naturalOrLegal === 'legal' ? /^\d{11}$/ : /^\d{14}$/).test(value);
      },
      message: 'شماره اقتصادی برای شخص حقوقی ۱۱ رقم و برای شخص حقیقی ۱۴ رقم است.',
    },
  },
  postalCode: {
    type: String, set: value => normalizeDigits(value).trim(),
    match: [/^\d{10}$/, 'کد پستی باید ۱۰ رقم باشد.'],
  },
  nationalId: {
    type: String,
    required: true,
    trim: true,
    set: normalizeNationalId,
    validate: {
      validator: function (value) {
        if (this?.naturalOrLegal === 'natural') {
          return isValidNaturalId(value);
        }

        if (this?.naturalOrLegal === 'legal') {
          return isValidLegalId(value);
        }

        return false;
      },
      message: 'کد ملی یا شناسه ملی واردشده معتبر نیست.',
    },
  },
  sessionVersion: { type: Number, default: 0 },
  isFirstLogin: {
    type: Boolean,
    default: true,
  },
  // Keep the primary code for legacy accounts and the existing account forms.
  role: {
    type: String,
    required: true,
    match: /^[a-z][a-z0-9_-]*$/,
  },
  roles: {
    type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Role', required: true }],
    default: undefined,
    validate: {
      validator: ids => Array.isArray(ids) && ids.length > 0 &&
        new Set(ids.map(String)).size === ids.length,
      message: 'حداقل یک نقش غیرتکراری لازم است.',
    },
  },
  title: {
    type: String,
    trim: true,
  },

  contactInfo: {
    type: [{
      _id: false,
      name: { type: String, trim: true },
      position: { type: String, trim: true },
      phoneNumber: {
        type: String,
        set: value => normalizePhoneNumber(value) || value,
        validate: {
          validator: value => !value || /^09\d{9}$/.test(value),
          message: 'شماره موبایل رابط معتبر نیست.',
        },
      },
    }],
    default: undefined,
  },

  isActive: {
    type: Boolean,
    default: true,
  },

  password: {
    type: String,
    required: [true, 'Please add a password'],
    select: false,
  },
}, { timestamps: true });

// Seeders still supply a single code. Resolve it before inserting the document.
UserSchema.pre('save', async function () {
  if (!this.isNew || this.roles !== undefined) return;
  const role = await Role.findOne({ code: this.role, isActive: true });
  if (!role) throw new Error('Active role missing. Run npm run seed:roles first.');
  this.roles = [role._id];
});

// Existing embedded contracts count until the data migration.
UserSchema.pre('save', async function () {
  if (!this.isNew && !this.isModified('role') && !this.isModified('roles')) return;
  const contractor = this.roles === undefined
    ? this.role === 'contractor'
    : !!(await Role.exists({ _id: { $in: this.roles }, code: 'contractor' }));
  const ownsContract = !!this.get('contractNumber') ||
    (!this.isNew || contractor) && !!(await Contract.exists({ $or: [{ user: this._id }, { 'ownershipHistory.owner': this._id }] }));
  if (contractor !== (this.role === 'contractor') || contractor !== ownsContract) {
    throw this.invalidate('roles', 'نقش طرف قرارداد و مالکیت قرارداد باید هم‌زمان برقرار باشند.');
  }
});

// Encrypt password using bcrypt
UserSchema.pre('save', async function () {
  if (!this.isModified('password')) {
    return;
  }

  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

// Sign JWT and return
UserSchema.methods.getSignedJwtToken = function () {
  return jwt.sign({ id: this._id, version: this.sessionVersion }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRE,
  });
};

// Match user entered password to hashed password in database
UserSchema.methods.matchPassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

export default mongoose.model('User', UserSchema);
