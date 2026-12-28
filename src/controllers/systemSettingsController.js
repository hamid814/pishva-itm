import moment from 'moment-jalaali';
import SystemSettings, { defaults, companyLimits, chargeDefaults, roundingUnits } from '../models/SystemSettings.js';
import { normalizeDigits } from '../utils/normalize.js';
import { parseDate, tehranToday } from '../utils/subscriptionFields.js';
import { formatJalaliDate } from '../utils/date.js';

export function superuserOnly(req, res, next) {
  if (!req.actorRoles.some(r => r.isActive && r.code === 'superuser')) {
    return res.status(403).json({ message: 'دسترسی به تنظیمات سیستم مجاز نیست.' });
  }
  next();
}

export async function defaultDueOn() {
  const { dueDays } = await SystemSettings.preferencesForUse();
  return dueDays == null ? '' : formatJalaliDate(moment(parseDate(tehranToday())).add(dueDays, 'days').toDate());
}

export async function getSettings(req, res) {
  const doc = await SystemSettings.findById('system')
    .slice('preferenceHistory', -20).slice('waterBillingHistory', -20)
    .slice('companyHistory', -20).slice('chargeBillingHistory', -20)
    .populate('preferenceHistory.by waterBillingHistory.by companyHistory.by chargeBillingHistory.by', 'name').lean();
  const history = [...(doc?.preferenceHistory ?? []), ...(doc?.waterBillingHistory ?? []), ...(doc?.companyHistory ?? []),
    ...(doc?.chargeBillingHistory ?? [])]
    .sort((a, b) => b.at - a.at).slice(0, 20);
  res.json({ company: doc?.company ?? {}, preferences: { ...defaults, ...doc?.preferences },
    chargeBilling: { ...chargeDefaults, ...doc?.chargeBilling },
    rules: doc?.waterBilling ?? { minDays: 0, minAmount: 0 }, history });
}

export async function saveChargeSettings(req, res) {
  const { calculationMethod, roundingUnit } = req.body ?? {};
  const raw = ['string', 'number'].includes(typeof roundingUnit) && normalizeDigits(roundingUnit).trim();
  if (!['monthly', 'daily'].includes(calculationMethod) || !/^10*$/.test(raw) ||
      !roundingUnits.includes(Number(raw))) {
    return res.status(400).json({ message: 'روش محاسبه یا مضرب گرد کردن شارژ معتبر نیست.' });
  }
  const chargeBilling = { calculationMethod, roundingUnit: Number(raw) };
  await SystemSettings.updateOne({ _id: 'system' }, {
    $set: { chargeBilling },
    $push: { chargeBillingHistory: { chargeBilling, by: req.user._id, at: new Date() } },
  }, { upsert: true, runValidators: true });
  res.json(chargeBilling);
}

export async function saveCompany(req, res) {
  const company = {};
  for (const [key, limit] of Object.entries(companyLimits)) {
    const value = req.body?.[key] ?? '';
    if (typeof value !== 'string' || value.trim().length > limit || (key === 'name' && !value.trim())) {
      return res.status(400).json({ message: 'نام شرکت و طول فیلدهای اطلاعات شرکت را بررسی کنید.' });
    }
    company[key] = value.trim();
  }
  await SystemSettings.updateOne({ _id: 'system' }, {
    $set: { company },
    $push: { companyHistory: { company, by: req.user._id, at: new Date() } },
  }, { upsert: true, runValidators: true });
  res.json(company);
}

export async function saveSettings(req, res) {
  const invalid = () => res.status(400).json({ message: 'مقادیر و محدوده مجاز تنظیمات را بررسی کنید.' });
  const input = req.body;
  if (typeof input?.managerApproval !== 'boolean') return invalid();
  const preferences = { managerApproval: input.managerApproval };
  for (const key of ['alertPercent', 'minReadings', 'dueDays', 'chequeDays']) {
    const raw = input[key];
    if (key === 'dueDays' && (raw === '' || raw === null)) {
      preferences[key] = null;
      continue;
    }
    if (!['number', 'string'].includes(typeof raw) || !/^\d+$/.test(normalizeDigits(raw).trim())) return invalid();
    preferences[key] = Number(normalizeDigits(raw).trim());
  }
  const doc = new SystemSettings({ preferences });
  try { await doc.validate(); }
  catch (error) {
    if (error.name === 'ValidationError') return invalid();
    throw error;
  }
  await SystemSettings.updateOne({ _id: 'system' }, {
    $set: { preferences },
    $push: { preferenceHistory: { preferences, by: req.user._id, at: new Date() } },
  }, { upsert: true, runValidators: true });
  res.json(preferences);
}

