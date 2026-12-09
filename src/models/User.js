const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const UserSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'please enter a name'],
    unique: true,
  },
  otherNames: {
    type: String,
  },
  phoneNumber: {
    type: String,
    // required: true,
    // unique: [true, 'phone already exists'],
    match: [
      /(^(0?9)|(\+?989))((14)|(13)|(12)|(19)|(18)|(17)|(15)|(16)|(11)|(10)|(90)|(91)|(92)|(93)|(94)|(95)|(96)|(32)|(30)|(33)|(35)|(36)|(37)|(38)|(39)|(00)|(01)|(02)|(03)|(04)|(05)|(41)|(20)|(21)|(22)|(23)|(31)|(34)|(9910)|(9911)|(9913)|(9914)|(9999)|(999)|(990)|(9810)|(9811)|(9812)|(9813)|(9814)|(9815)|(9816)|(9817)|(998))\d{7}/g,
      'Please add a valid phone number',
    ],
  },
  naturalOrLegal: {
    type: String,
    enum: {
      values: ['natural', 'legal'],
      message: 'a user is natural or leagl',
    },
    // required: true,
  },
  nationalId: {
    type: String,
    required: true,
  },
  role: {
    type: String,
    // required: true,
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
    // required: this.role === 'contractor',
  },
  hasOneContract: {
    type: Boolean,
    // required: true,
  },
  parentContractNumber: {
    type: Number, // itself number for parents
    // required: function () {
    //   console.log(this.hasOneContract);
    //   return !this.hasOneContract;
    // },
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
    // required: true,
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
