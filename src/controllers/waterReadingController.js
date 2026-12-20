import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { canEditReading } from '../utils/waterRoles.js';
import WaterReading from '../models/WaterReading.js';
import WaterSubscription from '../models/WaterSubscription.js';
import { hasPermission, permissions } from '../rbac.js';
import { isId, visitDate } from '../utils/subscriptionFields.js';
import { formatJalaliDate } from '../utils/date.js';
import SystemSettings from '../models/SystemSettings.js';
import { assessReading, averages, consumptionWarning } from '../utils/waterConsumption.js';

const allowed = ['readingDate', 'status', 'value', 'isEstimated', 'estimatedConsumption', 'description'];
const bad = (res, message) => res.status(400).json({ message });

// Keep the original values in the audit trail. Removing the live numeric fields
// frees the partial unique indexes for a replacement on the same day.
const mutable = [...allowed, 'assessment', 'review', 'cancelled'];
function snapshot(row) {
  return { ...Object.fromEntries(allowed.map(k => [k, row[k]])),
    readingDate: formatJalaliDate(row.readingDate), cancelled: !!row.cancelled,
    assessment: row.assessment ?? null };
}

function fieldsFor(row, keys = mutable) {
  const update = { $set: {}, $unset: {} };
  for (const key of keys) {
    if (row[key] == null) update.$unset[key] = 1;
    else update.$set[key] = row[key];
  }
  return update;
}

// A backdated insert may refresh an assessment even on a billed reading.
// In that case never write the meter fields or the billing references.
const assessmentFields = ['assessment', 'review'];
async function applyChange(before, after, change, applied, keys = mutable) {
  const push = { changes: { ...change, before: snapshot(before), after: snapshot(after) } };
  if (before.review && !after.review) {
    push.archivedReviews = { at: change.at, review: before.review, assessment: before.assessment };
  }
  const filter = { _id: before._id, __v: before.__v };
  if (keys === mutable) filter.activeBill = null;
  const result = await WaterReading.updateOne(filter,
    { ...fieldsFor(after, keys), $push: push, $inc: { __v: 1 } });
  if (result.matchedCount) applied.push({ before, keys, archived: !!push.archivedReviews });
  return !!result.matchedCount;
}

async function undoChanges(applied) {
  for (const { before, keys, archived } of applied.reverse()) {
    const pop = { changes: 1 };
    if (archived) pop.archivedReviews = 1;
    await WaterReading.updateOne({ _id: before._id, __v: before.__v + 1 },
      { ...fieldsFor(before, keys), $pop: pop, $inc: { __v: -1 } });
  }
}

export async function reviseReading(req, res) {
  const { id, readingId } = req.params;
  const { version, reason, action, ...body } = req.body ?? {};
  const cancel = action === 'cancel';
  const conflict = () => res.status(409).json({ message: 'سوابق تغییر کرده یا قرائت تکراری است. تاریخچه را دوباره باز کنید.' });
  if (!isId(id) || !isId(readingId) || !Number.isSafeInteger(version) ||
      (!cancel && action !== 'edit') || Object.keys(body).some(k => cancel || !allowed.includes(k)) ||
      (cancel && (typeof reason !== 'string' || !reason.trim() || reason.length > 1000))) {
    return bad(res, 'درخواست یا دلیل ابطال معتبر نیست.');
  }
  const branch = await WaterSubscription.findById(id).select('__v').lean();
  if (!branch) return missing(res);
  const rows = await WaterReading.find({ subscription: id, cancelled: { $ne: true } })
    .select('-changes').lean();
  const old = rows.find(r => String(r._id) === readingId);
  if (!old || old.__v !== version) return conflict();
  if (!rights(req, old)[cancel ? 'canCancel' : 'canEdit'] ||
      (body.isEstimated && !hasPermission(req.actorRoles, permissions.estimateReadings))) {
    return res.status(403).json({ message: 'اجازه تغییر این قرائت را ندارید.' });
  }
  const next = { ...old, review: null, assessment: null };
  if (cancel) {
    Object.assign(next, { cancelled: true, value: null, isEstimated: false, estimatedConsumption: null });
  } else {
    const readingDate = visitDate(body.readingDate);
    if (!readingDate || typeof body.status !== 'string' || (body.value != null && body.status !== 'normal') ||
        (body.description != null && typeof body.description !== 'string') ||
        (body.isEstimated !== undefined && typeof body.isEstimated !== 'boolean')) {
      return bad(res, 'اطلاعات قرائت معتبر نیست.');
    }
    const candidate = new WaterReading({ ...body, readingDate, subscription: id, createdBy: old.createdBy });
    try { await candidate.validate(); }
    catch { return bad(res, 'وضعیت، عدد صحیح نامنفی و توضیحات را بررسی کنید.'); }
    for (const key of allowed) next[key] = candidate[key];
  }
  const numericChanged = old.value !== next.value ||
    (old.value != null && old.readingDate.getTime() !== next.readingDate.getTime());
  if (!numericChanged && !cancel) {
    next.assessment = old.assessment;
    next.review = old.review;
    if (old.value != null) next.status = old.status;
  }
  const from = Math.min(old.readingDate, next.readingDate);
  const active = rows.map(r => r === old ? next : { ...r }).filter(r => !r.cancelled)
    .sort((a, b) => a.readingDate - b.readingDate || String(a._id).localeCompare(String(b._id)));
  const history = [];
  const updates = [[old, next]];
  const settings = await SystemSettings.preferencesForUse();
  const originals = new Map(rows.map(r => [r._id, r]));
  for (const row of active) {
    if (row.value == null) continue;
    const prev = history.at(-1);
    if (prev && prev.readingDate >= row.readingDate) return conflict();
    if (prev && prev.value > row.value) return bad(res, 'عدد با ترتیب قرائت‌ها سازگار نیست.');
    if (!numericChanged || row.readingDate < from) {
      history.push(row);
      continue;
    }
    const assessment = assessReading(history, row, settings);
    history.push(row);
    if (row !== next && isDeepStrictEqual(assessment, row.assessment ?? null)) continue;
    if (row.activeBill) return conflict();
    row.assessment = assessment;
    row.status = 'normal';
    row.review = null;
    if (row !== next) updates.push([originals.get(row._id), row]);
  }
  if (!cancel && isDeepStrictEqual(snapshot(old), snapshot(next))) return bad(res, 'تغییری وارد نشده است.');
  const at = new Date();
  const applied = [];
  let committed = false;
  try {
    for (const [before, after] of updates) {
      const change = { action: before === old ? action : 'recalculate', at, actor: req.user._id,
        reason: cancel && before === old ? reason.trim() : undefined };
      if (!await applyChange(before, after, change, applied)) return conflict();
    }
    const last = history.at(-1);
    const visit = active.at(-1);
    const result = await WaterSubscription.updateOne({ _id: id, __v: branch.__v }, {
      $set: { ...averages(history, settings.minReadings), latestReading: last?.value ?? null, latestReadingAt: last?.readingDate ?? null,
        latestMeterStatus: visit?.status ?? null, latestMeterStatusAt: visit?.readingDate ?? null },
      $inc: { __v: 1 },
    });
    committed = !!result.matchedCount;
    if (!committed) return conflict();
    return res.json({ warning: consumptionWarning(next.assessment) });
  } catch (error) {
    if (error.code === 11000) return conflict();
    throw error;
  } finally {
    if (!committed) await undoChanges(applied);
  }
}
const missing = res => res.status(404).json({ message: 'انشعاب پیدا نشد.' });
const serialize = row => ({
  ...row, readingDate: formatJalaliDate(row.readingDate), warning: consumptionWarning(row.assessment),
});

function rights(req, row) {
  const unlocked = !row.cancelled && !row.activeBill;
  const own = { ...row, createdBy: row.createdBy?._id ?? row.createdBy };
  return {
    canEdit: unlocked && canEditReading(req.actorRoles, req.user._id, own, { hasActiveBill: !!row.activeBill })
      && (!row.isEstimated || hasPermission(req.actorRoles, permissions.estimateReadings)),
    canCancel: unlocked && hasPermission(req.actorRoles, permissions.updateReadings),
  };
}

export async function listReadings(req, res) {
  const { id } = req.params;
  const page = Number(req.query.page ?? 1);
  const limit = 10;
  if (!isId(id) || !Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(page * limit)) {
    return bad(res, 'شناسه انشعاب یا صفحه معتبر نیست.');
  }
  if (!await WaterSubscription.exists({ _id: id })) return missing(res);
  const filter = { subscription: id };
  const [rows, total] = await Promise.all([
    WaterReading.find(filter).sort({ readingDate: -1, _id: -1 }).skip((page - 1) * limit).limit(limit)
      .select('-review').populate('createdBy changes.actor', 'name').lean(),
    WaterReading.countDocuments(filter),
  ]);
  return res.json({ readings: rows.map(row => ({ ...serialize(row), ...rights(req, row) })),
    pagination: { page, total, totalPages: Math.ceil(total / limit) } });
}

export async function getReadingPhoto(req, res) {
  const { id, readingId } = req.params;
  if (!isId(id) || !isId(readingId)) return bad(res, 'شناسه انشعاب یا قرائت معتبر نیست.');
  const reading = await WaterReading.findOne({ _id: readingId, subscription: id }).select('photo');
  if (!reading?.photo) return res.status(404).json({ message: 'تصویر قرائت پیدا نشد.' });
  return res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' })
    .type('image/jpeg').send(reading.photo);
}

export async function createReading(req, res) {
  const { id } = req.params;
  const { syncKey, ...body } = req.body ?? {};
  const readingDate = visitDate(body.readingDate);
  if (!isId(id) || !readingDate || Object.keys(body).some(key => !allowed.includes(key)) ||
      typeof body.status !== 'string' || (body.description != null && typeof body.description !== 'string') ||
      (body.isEstimated !== undefined && typeof body.isEstimated !== 'boolean')) {
    return bad(res, 'اطلاعات قرائت یا تاریخ شمسی معتبر نیست. تاریخ آینده مجاز نیست.');
  }
  if ((body.isEstimated || body.estimatedConsumption != null) &&
      !hasPermission(req.actorRoles, permissions.estimateReadings)) {
    return res.status(403).json({ message: 'اجازه ثبت مصرف علی‌الحساب ندارید.' });
  }
  if (body.value != null && body.status !== 'normal') return bad(res, 'عدد واقعی فقط برای قرائت سالم مجاز است.');
  const branch = await WaterSubscription.findById(id).select('__v latestReadingAt latestMeterStatusAt').lean();
  if (!branch) return missing(res);
  const reading = new WaterReading({ ...body, readingDate, subscription: id, createdBy: req.user._id });
  if (syncKey !== undefined) {
    if (typeof syncKey !== 'string' || !/^[a-f0-9]{24}:[a-f0-9]{32}$/.test(syncKey) ||
        !syncKey.startsWith(req.user._id + ':')) return bad(res, 'شناسه همگام‌سازی یا حساب کاربری معتبر نیست.');
    const hash = createHash('sha256').update(JSON.stringify([id, ...allowed.map(key => body[key])]))
      .update(req.readingPhoto ?? '').digest('hex');
    const prior = await WaterReading.findOne({ syncKey }).select('+syncHash +syncComplete').lean();
    if (prior) {
      if (prior.syncHash !== hash || !prior.syncComplete) {
        return res.status(409).json({ message: 'درخواست متفاوت یا در حال پردازش است. سابقه را بررسی کنید.' });
      }
      delete prior.syncHash;
      delete prior.syncComplete;
      const saved = serialize(prior);
      return res.json({ reading: saved, warning: saved.warning });
    }
    reading.syncKey = syncKey;
    reading.syncHash = hash;
  }
  if (req.readingPhoto) {
    reading.photo = req.readingPhoto;
    reading.hasPhoto = true;
  }
  const fields = {};
  const recalculations = [];
  try {
    await reading.validate();
    if (reading.value != null && reading.status === 'normal') {
      const history = await WaterReading.find({
        subscription: id, value: { $type: 'number' }, isEstimated: false, cancelled: { $ne: true },
      }).select('readingDate value').sort({ readingDate: 1 }).lean();
      const index = history.findIndex(row => row.readingDate >= readingDate);
      const position = index === -1 ? history.length : index;
      const before = history[position - 1];
      const after = history[position];
      if (after?.readingDate.getTime() === readingDate.getTime()) {
        return res.status(409).json({ message: 'برای این تاریخ قبلاً عدد کنتور ثبت شده است.' });
      }
      if ((before && reading.value < before.value) || (after && reading.value > after.value)) {
        return bad(res, 'عدد کنتور با قرائت‌های قبل یا بعد سازگار نیست. خرابی یا تعویض را بررسی کنید.');
      }
      const settings = await SystemSettings.preferencesForUse();
      reading.assessment = assessReading(history.slice(0, position), reading, settings);
      history.splice(position, 0, reading);
      if (after) {
        const later = await WaterReading.find({ subscription: id, readingDate: { $gt: readingDate },
          value: { $type: 'number' }, isEstimated: false, cancelled: { $ne: true } })
          .select('-changes').sort({ readingDate: 1 }).lean();
        const previous = history.slice(0, position + 1);
        for (const row of later) {
          const assessment = assessReading(previous, row, settings);
          previous.push(row);
          if (!isDeepStrictEqual(assessment, row.assessment ?? null)) {
            recalculations.push([row, { ...row, assessment, review: null }]);
          }
        }
      }
      Object.assign(fields, averages(history, settings.minReadings));
    }
    await reading.save();
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'برای این تاریخ قبلاً قرائت یا مصرف علی‌الحساب ثبت شده است.' });
    if (error.name === 'ValidationError') return bad(res, 'وضعیت، عدد صحیح نامنفی یا توضیح مصرف علی‌الحساب را بررسی کنید.');
    throw error;
  }
  if (!branch.latestMeterStatusAt || readingDate >= branch.latestMeterStatusAt) {
    fields.latestMeterStatus = reading.status;
    fields.latestMeterStatusAt = readingDate;
  }
  if (reading.value != null && (!branch.latestReadingAt || readingDate > branch.latestReadingAt)) {
    fields.latestReading = reading.value;
    fields.latestReadingAt = readingDate;
  }
  const applied = [];
  let committed = false;
  const conflict = () => res.status(409).json({ message: 'اطلاعات انشعاب تغییر کرد. دوباره تلاش کنید.' });
  try {
    const change = { action: 'recalculate', at: new Date(), actor: req.user._id };
    for (const [before, after] of recalculations) {
      if (!await applyChange(before, after, change, applied, assessmentFields)) return conflict();
    }
    const result = await WaterSubscription.updateOne({ _id: id, __v: branch.__v },
      { $set: fields, $inc: { __v: 1 } });
    if (result.matchedCount) {
      committed = true;
      if (syncKey) {
        // The subscription has committed. Never roll back its reading on a receipt write failure.
        await WaterReading.updateOne({ _id: reading._id }, { $set: { syncComplete: true } })
          .catch(() => null);
      }
      const saved = serialize(reading.toObject({ useProjection: true }));
      delete saved.syncKey;
      delete saved.syncHash;
      delete saved.photo;
      return res.status(201).json({ reading: saved, warning: saved.warning });
    }
    return conflict();
  } finally {
    if (!committed) {
      await undoChanges(applied);
      await WaterReading.deleteOne({ _id: reading._id });
    }
  }
}
