import WaterReading from '../models/WaterReading.js';
import { formatJalaliDate } from '../utils/date.js';
import { isId } from '../utils/subscriptionFields.js';
import { consumptionWarning } from '../utils/waterConsumption.js';

const suspicious = {
  $or: [{ 'assessment.alerts.0': { $exists: true } }, { 'assessment.consumption': 0 }],
};
const decisions = ['confirmed', 'dismissed'];

export async function listAnomalies(req, res) {
  const { state = 'pending', kind = 'all', page = '1' } = req.query;
  const limit = 10;
  if (!['all', 'pending', ...decisions].includes(state) || !['all', 'high', 'low', 'zero'].includes(kind) ||
      typeof page !== 'string' || !/^[1-9]\d*$/.test(page) || !Number.isSafeInteger(Number(page) * limit)) {
    return res.status(400).json({ message: 'فیلتر یا شماره صفحه معتبر نیست.' });
  }
  const filter = { ...suspicious };
  if (state === 'pending') filter.review = null;
  else if (state !== 'all') filter['review.decision'] = state;
  if (kind === 'zero') filter['assessment.consumption'] = 0;
  if (kind === 'high') filter['assessment.alerts.deviation'] = { $gt: 0 };
  if (kind === 'low') {
    filter['assessment.consumption'] = { $gt: 0 };
    filter['assessment.alerts.deviation'] = { $lt: 0 };
  }
  const [rows, total] = await Promise.all([
    WaterReading.find(filter).sort({ readingDate: -1, _id: -1 }).skip((Number(page) - 1) * limit).limit(limit)
      .select('subscription readingDate value description assessment status createdBy review hasPhoto')
      .populate('createdBy review.reviewedBy', 'name')
      .populate({
        path: 'subscription', select: 'street contracts meterSerialNumber',
        populate: [
          { path: 'street', select: 'name' },
          { path: 'contracts', select: 'contractNumber user', populate: { path: 'user', select: 'name' } },
        ],
      }).lean(),
    WaterReading.countDocuments(filter),
  ]);
  const anomalies = rows.map(row => ({
    ...row, readingDate: formatJalaliDate(row.readingDate), warning: consumptionWarning(row.assessment),
  }));
  return res.json({ anomalies, pagination: { page: Number(page), total, totalPages: Math.ceil(total / limit) } });
}

export async function reviewAnomaly(req, res) {
  const { decision, note = '' } = req.body ?? {};
  if (!isId(req.params.id) || !decisions.includes(decision) || typeof note !== 'string' || note.length > 1000) {
    return res.status(400).json({ message: 'نتیجه بررسی یا توضیحات معتبر نیست.' });
  }
  const filter = { _id: req.params.id, ...suspicious };
  const review = { decision, note: note.trim(), reviewedBy: req.user._id, reviewedAt: new Date() };
  const result = await WaterReading.updateOne({ ...filter, review: null },
    { $set: { review }, $inc: { __v: 1 } }, { runValidators: true });
  if (result.matchedCount) return res.json({ review });
  if (!await WaterReading.exists(filter)) return res.status(404).json({ message: 'مورد مشکوک پیدا نشد.' });
  return res.status(409).json({ message: 'این مورد قبلاً بررسی شده است. فهرست را به‌روز کنید.' });
}
