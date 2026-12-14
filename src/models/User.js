import mongoose from 'mongoose';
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
  isFirstLogin: {
    type: Boolean,
    default: true,
  },
  role: {
    type: String,
    required: true,
    enum: [
      'contractor',
      'superuser',
      'boardmember',
      'admin', // todo: make it so that they cant create a user with admin or superuser role from api
      'security',
      'employee',
      'accountant',
    ],
  },
  contractNumber: {
    /*  یکتا بودن شماره قرارداد توسط ایندکس بررسی میشود  */
    type: Number,
    required: function () {
      return this.role === 'contractor';
    },
    immutable: true,
    min: [1, 'شماره قرارداد باید عددی مثبت باشد.'],
    validate: [Number.isSafeInteger, 'شماره قرارداد باید عدد صحیح معتبر باشد.'],
  },
  hasOneContract: {
    type: Boolean,
    default: true,
  },
  parentContractNumber: {
    type: Number, // itself number for parents
    required: function () {
      return this.role === 'contractor' && !this.hasOneContract;
    },
    min: [1, 'شماره قرارداد مادر باید مثبت باشد.'],
    validate: [Number.isSafeInteger, 'شماره قرارداد مادر باید عدد صحیح معتبر باشد.'],
  },
  calculatedChargeDebt: {
    type: Number,
    default: 0,
  },
  calculatedWaterBillDebt: {
    type: Number,
    default: 0,
  },
  hasExitPermit: {
    type: Boolean,
    default: true,
  },
  temporaryExitPermit: {
    type: String, // format from moment-jalaali package
  },
  area: {
    type: Number,
    required: function () {
      return this.role === 'contractor';
    },
    min: [0.01, 'مساحت باید بیشتر از صفر باشد.'],
  },
  waterBranchSize: {
    type: Number,
    default: 0,
  },
  contractStartDate: {
    type: String, // format from moment-jalaali package
  },
  latestWaterCounterState: String, // todo: probably enum...
  title: {
    type: String,
    trim: true,
  },

  businessType: {
    type: String,
    trim: true,
  },

  contactInfo: {
    name: {
      type: String,
      trim: true,
    },
    position: {
      type: String,
      trim: true,
    },
  },

  address: {
    type: String,
    trim: true,
  },

  plateNumber: {
    type: String,
    trim: true,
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

/**
 * todo
 * تو پروداکشن ایندکس های سفارشی درست کنم
 * چون کارمند ها شماره قرارداد ندارند
 * و شماره قرارداد تکراری هم دیتابیس اجازه نمیده
 * شماره قرارداد همه کارمندا میشه نال
 * و اجازه ساخت نماینده
 * 
 * باید این ایندکس رو بذارم:
 * db.users.createIndex(
  { contractNumber: 1 },
  {
    unique: true,
    partialFilterExpression: {
      role: 'contractor',
      contractNumber: { $type: 'number' },
    },
    name: 'unique_contractor_contract_number',
  }
)
 */

UserSchema.index(
  { contractNumber: 1 },
  {
    unique: true,
    partialFilterExpression: {
      role: 'contractor',
      contractNumber: { $type: 'number' },
    },
    name: 'unique_contractor_contract_number',
  },
);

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
  return jwt.sign({ id: this._id, role: this.role }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRE,
  });
};

// Match user entered password to hashed password in database
UserSchema.methods.matchPassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

export default mongoose.model('User', UserSchema);
