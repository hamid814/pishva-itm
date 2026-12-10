const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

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
      'admin',
      'security',
      'employee',
      'accountant',
    ],
  },
  contractNumber: {
    type: Number,
    required: this.role === 'contractor',
  },
  hasOneContract: {
    type: Boolean,
    default: true,
  },
  parentContractNumber: {
    type: Number, // itself number for parents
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
    // required: function () {
    //   return this.role === 'contractor';
    // },
  },
  waterBranchSize: {
    type: Number,
    default: 0,
  },
  contractStartDate: {
    type: String, // format from moment-jalaali package
  },
  latestWaterCounterState: String, // todo: probably enum...
  password: {
    type: String,
    required: [true, 'Please add a password'],
    select: false,
  },
});

// Encrypt password using bcrypt
UserSchema.pre('save', async function () {
  if (!this.isModified('password')) {
    next();
  }

  const salt = await bcrypt.genSalt(10);
  this.password = bcrypt.hash(this.password, salt);
});

// Sign JWT and return
UserSchema.methods.getSignedJwtToken = function () {
  return jwt.sign({ id: this._id }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRE,
  });
};

// Match user entered password to hashed password in database
UserSchema.methods.matchPassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

module.exports = mongoose.model('User', UserSchema);
