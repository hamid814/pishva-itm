import mongoose from 'mongoose';

const threshold = () => ({ type: Number, min: 0, required: true, validate: Number.isSafeInteger });
export const chargeDefaults = { calculationMethod: 'monthly', roundingUnit: 1 };
export const roundingUnits = Array.from({ length: 16 }, (_, n) => 10 ** n);
const chargeBilling = new mongoose.Schema({
  calculationMethod: { type: String, enum: ['monthly', 'daily'], required: true },
  roundingUnit: { type: Number, enum: roundingUnits, required: true },
}, { _id: false });
const rules = new mongoose.Schema({ minDays: threshold(), minAmount: threshold() }, { _id: false });
export const defaults = { alertPercent: 50, minReadings: 2, dueDays: null, managerApproval: false, chequeDays: 3 };
const preferences = new mongoose.Schema({
  alertPercent: { ...threshold(), min: 1, max: 100 },
  minReadings: { ...threshold(), min: 2, max: 1000 },
  dueDays: { ...threshold(), required: false, max: 3650, validate: v => v == null || Number.isSafeInteger(v) },
  managerApproval: { type: Boolean, required: true },
  chequeDays: { ...threshold(), max: 365 },
}, { _id: false });
export const companyLimits = {
  name: 150, nationalId: 20, registrationNumber: 30, economicCode: 30,
  phone: 50, postalCode: 20, address: 300,
};
const company = new mongoose.Schema(Object.fromEntries(Object.entries(companyLimits)
  .map(([key, maxlength]) => [key, { type: String, trim: true, maxlength }])), { _id: false });
const schema = new mongoose.Schema({
  _id: { type: String, default: 'system' },
  company,
  companyHistory: [{
    _id: false, company, at: { type: Date, required: true },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  }],
  preferences,
  preferenceHistory: [{
    _id: false, preferences, at: { type: Date, required: true },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  }],
  chargeBilling: { type: chargeBilling, default: () => ({ ...chargeDefaults }) },
  chargeBillingHistory: [{
    _id: false, chargeBilling, at: { type: Date, required: true },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  }],
  waterBilling: rules,
  waterBillingHistory: [{
    _id: false, rules, at: { type: Date, required: true },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  }],
}, { timestamps: true });

schema.statics.preferencesForUse = async function () {
  const settings = await this.findById('system').select('preferences').lean();
  return { ...defaults, ...settings?.preferences };
};

export default mongoose.model('SystemSettings', schema);
