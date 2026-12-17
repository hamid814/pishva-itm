import { defaultDueOn } from './systemSettingsController.js';
import moment from 'moment-jalaali';
import SystemSettings from '../models/SystemSettings.js';
import WaterSubscription from '../models/WaterSubscription.js';
import WaterReading from '../models/WaterReading.js';
import Bill from '../models/Bill.js';
import { normalizeDigits } from '../utils/normalize.js';
import { isId, parseDate, tehranToday } from '../utils/subscriptionFields.js';
import { calculateBill } from './waterBillController.js';

async function currentRules() {
  const settings = await SystemSettings.findById('system').select('waterBilling').lean();
  return settings?.waterBilling ?? { minDays: 0, minAmount: 0 };
}

export async function getRules(req, res) {
  res.json({ ...await currentRules(), defaultDueOn: await defaultDueOn() });
}

export async function saveRules(req, res) {
  const rules = {};
  for (const key of ['minDays', 'minAmount']) {
    const raw = req.body?.[key];
    const value = normalizeDigits(raw).trim();
    if (!['string', 'number'].includes(typeof raw) || !/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) {
      return res.status(400).json({ message: 'حداقل روز و مبلغ باید عدد صحیح نامنفی باشند.' });
    }
    rules[key] = Number(value);
  }
  await SystemSettings.updateOne({ _id: 'system' }, {
    $set: { waterBilling: rules },
    $push: { waterBillingHistory: { rules, by: req.user._id, at: new Date() } },
  }, { upsert: true, runValidators: true });
  res.json(rules);
}

async function evaluate({ id, token }, actor, dueOn, rules, issue) {
  const branch = await WaterSubscription.findById(id).select('contracts __v meterType connectionHistory latestMeterStatus');
  if (!branch) return { message: 'انشعاب پیدا نشد.' };
  if (branch.connectionStatus !== 'connected') return { message: 'انشعاب قطع است یا وضعیت اتصال مشخص نیست.' };
  if (!branch.meterType || branch.latestMeterStatus !== 'normal') return { message: 'آخرین بازدید سالم نیست یا کنتور نصب نشده است.' };
  const filter = { subscription: id, cancelled: { $ne: true }, value: { $type: 'number' }, isEstimated: false };
  const latest = await WaterReading.find(filter).select('readingDate value').sort({ readingDate: -1 }).limit(2).lean();
  if (latest.length < 2) return { message: 'دو قرائت واقعی لازم است.' };
  const [period] = await Bill.aggregate([
    { $match: { 'lines.sourceId': branch._id, status: { $in: ['issued', 'partial', 'paid'] } } },
    { $unwind: '$lines' },
    { $match: { 'lines.sourceId': branch._id, 'lines.water.end': { $exists: true } } },
    { $sort: { 'lines.water.end': -1, 'lines.water.isEstimated': 1 } }, { $limit: 1 },
    { $project: { reading: '$lines.water.toReading', estimated: '$lines.water.isEstimated' } },
  ]);
  if (period?.estimated) return { message: 'قبض علی‌الحساب به تسویه دستی نیاز دارد.' };
  const first = period ? await WaterReading.findOne({ ...filter, _id: period.reading }).select('readingDate value') : latest[1];
  const last = latest[0];
  if (!first || first.readingDate >= last.readingDate) return { message: 'قرائت جدید پس از آخرین قبض وجود ندارد.' };
  const days = moment(last.readingDate).diff(moment(first.readingDate), 'days');
  if (days < rules.minDays) return { days, message: 'فاصله قرائت‌ها کمتر از حداقل روز است.' };
  if (last.value <= first.value) return { days, message: 'مصرف مثبت نیست. بررسی دستی لازم است.' };
  const input = { fromReading: String(first._id), toReading: String(last._id), dueOn, token };
  const { body } = await calculateBill(id, actor, input, issue, { branch, rules });
  const { start, end, volume, total, tax, warnings, number, message } = body;
  return { days, start, end, volume, total, tax, warnings, number, message, token: body.token };
}

async function batch(req, res, issue) {
  const { items, dueOn } = req.body ?? {};
  if (!parseDate(dueOn) || normalizeDigits(dueOn) < tehranToday() || !Array.isArray(items) ||
      !items.length || items.length > 10 || items.some(i => !isId(i?.id) ||
        (issue && (typeof i.token !== 'string' || !/^[a-f0-9]{64}$/.test(i.token)))) ||
      new Set(items.map(i => i.id.toLowerCase())).size !== items.length) {
    return res.status(400).json({ message: 'سررسید و انتخاب حداکثر ۱۰ انشعاب متفاوت را بررسی کنید.' });
  }
  const rules = await currentRules();
  const results = [];
  for (const item of items) {
    try {
      const row = await evaluate(item, req.user._id, dueOn, rules, issue);
      results.push({ id: item.id, ...row });
    } catch (error) {
      console.error('Smart water bill', item.id, error);
      results.push({ id: item.id, message: 'نتیجه نامشخص است. فهرست قبوض را بررسی کنید.' });
    }
  }
  return res.json({ rules, results });
}

export const previewSmart = (req, res) => batch(req, res, false);
export const issueSmart = (req, res) => batch(req, res, true);
