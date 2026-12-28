import ChargeTariff, { tariffFields } from '../models/ChargeTariff.js';
import Bill from '../models/Bill.js';
import { isId, parseDate } from '../utils/subscriptionFields.js';
import { normalizeDigits } from '../utils/normalize.js';

const invalid = res => res.status(400).json({ message: 'مشخصات یا بازه تعرفه شارژ معتبر نیست.' });
const conflict = (res, message) => res.status(409).json({ message });
const date = value => typeof value === 'string' ? normalizeDigits(value).trim() : '';

export async function listChargeTariffs(req, res) {
  const { from, to, page = '1', history = 'false' } = req.query;
  if ((from !== undefined && !parseDate(date(from))) || (to !== undefined && !parseDate(date(to))) ||
      (from && to && date(from) > date(to)) || !['true', 'false'].includes(history) ||
      !Number.isSafeInteger(Number(page)) || Number(page) < 1) return invalid(res);
  const filter = {
    ...(history !== 'true' && { deletedAt: null }),
    ...(from && { effectiveTo: { $gte: date(from) } }),
    ...(to && { effectiveFrom: { $lte: date(to) } }),
  };
  const limit = 20;
  const [tariffs, total] = await Promise.all([
    ChargeTariff.find(filter).select(history === 'true' ? '-days' : '-days -history')
      .sort({ effectiveFrom: -1, _id: -1 }).skip((Number(page) - 1) * limit).limit(limit).lean(),
    ChargeTariff.countDocuments(filter),
  ]);
  res.json({ tariffs, pagination: { page: Number(page), total, totalPages: Math.ceil(total / limit) } });
}

function readChanges(input) {
  const changes = {};
  for (const [key, value] of Object.entries(input)) {
    if (!tariffFields.includes(key)) return null;
    if (key === 'fixedAmount' || key === 'ratePerSquareMeter') {
      if (!['string', 'number'].includes(typeof value)) return null;
      const digits = normalizeDigits(value).trim();
      if (!/^\d+$/.test(digits) || !Number.isSafeInteger(Number(digits))) return null;
      changes[key] = Number(digits);
    } else {
      if (typeof value !== 'string') return null;
      changes[key] = value;
    }
  }
  return Object.keys(changes).length ? changes : null;
}

let ready;
export async function changeChargeTariff(req, res) {
  const creating = req.method === 'POST';
  const deleting = req.method === 'DELETE';
  const { __v, confirmDrafts, ...input } = req.body ?? {};
  const changes = deleting ? {} : readChanges(input);
  if (!changes || (!creating && (!isId(req.params.id) || !Number.isSafeInteger(__v))) ||
      (deleting && Object.keys(input).length)) return invalid(res);
  // Fail closed even when production autoIndex is disabled.
  ready ??= ChargeTariff.createIndexes().catch(error => { ready = null; throw error; });
  await ready;
  const tariff = creating ? new ChargeTariff({ createdBy: req.user._id }) :
    await ChargeTariff.findOne({ _id: req.params.id, deletedAt: null });
  if (!tariff) return res.status(404).json({ message: 'تعرفه پیدا نشد.' });
  const stale = () => conflict(res, 'تعرفه تغییر کرده است. فهرست را به‌روز کنید.');
  if (!creating) {
    if (tariff.__v !== __v) return stale();
    tariff.$where = { issueRevision: null };
    const ref = { 'lines.charge.tariff': tariff._id };
    if (await Bill.exists({ ...ref, status: { $ne: 'draft' } })) {
      return conflict(res, 'تعرفه دارای سابقه صدور قابل تغییر یا حذف نیست.');
    }
    const drafts = await Bill.countDocuments({ ...ref, status: 'draft' });
    if (drafts && confirmDrafts !== true) {
      return res.status(409).json({ drafts, message: 'پیش‌نویس‌های مرتبط نیازمند بازبینی خواهند بود. تغییر را تأیید کنید.' });
    }
    const at = new Date();
    tariff.history.push({ ...Object.fromEntries(tariffFields.map(k => [k, tariff[k]])), at, by: req.user._id });
    if (deleting) tariff.deletedAt = at;
  }
  tariff.set(changes);
  try {
    await tariff.save();
  } catch (error) {
    if (error.code === 11000) return conflict(res, 'بازه با تعرفه دیگری هم‌پوشانی دارد.');
    if (['VersionError', 'DocumentNotFoundError'].includes(error.name)) return stale();
    if (error.name === 'ValidationError') return invalid(res);
    throw error;
  }
  const { days, ...result } = tariff.toObject();
  return res.status(creating ? 201 : 200).json({ tariff: result });
}
