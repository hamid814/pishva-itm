import mongoose from 'mongoose';
import BillBatch, { ChargeBillBatch, batchStates } from '../models/BillBatch.js';
import User from '../models/User.js';
import Contract from '../models/Contract.js';
import SystemSettings, { chargeDefaults } from '../models/SystemSettings.js';
import { defaultDueOn } from './systemSettingsController.js';
import { applyChargeDiscounts } from '../utils/chargeCost.js';
import Bill from '../models/Bill.js';
import { isId } from '../utils/subscriptionFields.js';
import { checkDraft, digest, issueCharge, previewCharge, requireInput } from '../services/chargeBilling.js';

const limit = 20;
const idle = () => ({ $or: [{ busyUntil: null }, { busyUntil: { $lte: new Date() } }] });
const lease = () => new Date(Date.now() + 300000);
const requestKey = value => typeof value === 'string' && /^[\w.-]{1,128}$/.test(value);
const conflict = 'عملیات تغییر کرده یا در حال اجراست. وضعیت را دوباره بررسی کنید.';
let ready;

function endpoint(handler) {
  return async (req, res) => {
    try {
      await handler(req, res);
    } catch (error) {
      if ([400, 404, 409].includes(error.status)) return res.status(error.status).json({ message: error.message });
      if (error.code === 11000 || error.name === 'VersionError') return res.status(409).json({ message: conflict });
      if (error.name === 'ValidationError' || error instanceof RangeError) {
        return res.status(400).json({ message: 'مشخصات عملیات یا بازه معتبر نیست.' });
      }
      throw error;
    }
  };
}

async function load(id) {
  requireInput(isId(id), 'شناسه عملیات معتبر نیست.');
  const batch = await BillBatch.findOne({ _id: id, deletedAt: null }).lean();
  requireInput(batch, 'عملیات پیدا نشد.', 404);
  if (batch.type === 'charge' && batch.status === 'issuing' && batch.busyUntil <= new Date()) {
    await Bill.recoverChargeClaims(batch.contractIds);
    return finish(batch, batch.failures);
  }
  return batch;
}

function pageOf(req) {
  const page = Number(req.query.page ?? 1);
  requireInput(Number.isSafeInteger(page) && page >= 1 && page <= 10000000, 'شماره صفحه معتبر نیست.');
  return page;
}

async function summary(batch, failures = batch.failures) {
  const rows = await Bill.find({ batch: batch._id }).select('status total subtotal lines.discount').lean();
  const drafts = rows.filter(r => r.status === 'draft').length;
  const issued = rows.length - drafts;
  const visible = new Set(rows.filter(r => r.status === 'draft').map(r => String(r._id)));
  failures = failures.filter(e => !e.billId || visible.has(String(e.billId)));
  const pending = drafts || failures.length;
  const status = !pending ? 'completed' : issued ? 'partial' : 'draft';
  const active = rows.filter(r => r.status !== 'cancelled');
  const counts = { issued, drafts, errors: failures.length, cancelled: rows.length - active.length,
    amount: active.reduce((sum, r) => sum + r.subtotal + r.lines.reduce((n, l) => n + (l.discount ?? 0), 0), 0),
    issuedTotal: active.reduce((sum, r) => sum + (r.status === 'draft' ? 0 : r.total), 0),
    draftTotal: active.reduce((sum, r) => sum + (r.status === 'draft' ? r.total : 0), 0),
    total: active.reduce((sum, r) => sum + r.total, 0) };
  return { counts, failures, status };
}

export async function syncBatch(id) {
  if (!id) return;
  const batch = await BillBatch.findOne({ _id: id, deletedAt: null, ...idle() }).lean();
  if (!batch) return;
  await BillBatch.updateOne({ _id: id, __v: batch.__v, ...idle() },
    { $set: await summary(batch), $inc: { __v: 1 } });
}

async function finish(batch, failures, settings = {}) {
  const values = await summary(batch, failures);
  const result = await ChargeBillBatch.findOneAndUpdate({ _id: batch._id, __v: batch.__v, deletedAt: null },
    { $set: { ...values, ...settings }, $unset: { busyUntil: 1 }, $inc: { __v: 1 } }, { returnDocument: 'after' }).lean();
  requireInput(result, conflict, 409);
  return result;
}

function candidates(preview, selected) {
  const rows = preview.results.flatMap(r => r.candidates);
  return selected ? rows.filter(c => selected.includes(c.key)) : rows;
}

function failure(error, data) {
  const stale = error.name === 'VersionError' || error.code === 11000;
  return { ...data, code: stale || error.status === 409 ? 'CONFLICT' : 'INVALID',
    message: stale ? conflict : error.status || error instanceof RangeError
      ? error.message : 'ثبت قبض انجام نشد. وضعیت را دوباره بررسی کنید.' };
}

async function materialize(batch, preview, refresh = false) {
  const failures = preview.results.flatMap(r => r.errors.map(error =>
    ({ contractId: r.contractId, code: 'SOURCE', ...error })));
  const existing = await Bill.collection.find({ batch: batch._id },
    { projection: { candidateKey: 1, status: 1, discarded: 1, 'lines.sourceId': 1,
      'lines.charge.start': 1, 'lines.charge.end': 1 } }).toArray();
  const byKey = new Map(existing.map(b => [b.candidateKey, b]));
  const next = candidates(preview, batch.selectedKeys);
  const active = existing.filter(b => !b.discarded);
  for (const b of active) {
    if (b.status === 'draft' && !next.some(c => c.key === b.candidateKey)) {
      failures.push({ billId: b._id, contractId: b.lines[0].sourceId, code: 'STALE',
        message: 'بازه یا مالک تغییر کرده است. پیش‌نویس قبلی و پیشنهاد جدید را بررسی کنید.' });
    }
  }
  for (const candidate of next) {
    const old = byKey.get(candidate.key);
    if (old && (!refresh || old.discarded || old.status !== 'draft')) continue;
    try {
      if (!old) {
        if (active.some(b => b.lines[0].sourceId.equals(candidate.contractId) &&
            b.lines[0].charge.start < candidate.end && b.lines.at(-1).charge.end > candidate.start)) continue;
        await Bill.create({ batch: batch._id, candidateKey: candidate.key, sourceHash: candidate.sourceHash,
          createdBy: batch.createdBy, contractor: candidate.contractor, dueOn: batch.dueOn, lines: candidate.lines });
      } else {
        const draft = await Bill.findOne({ _id: old._id, status: 'draft', issueClaim: null });
        if (!draft || draft.sourceHash === candidate.sourceHash) continue;
        const compatible = draft.lines.length === candidate.lines.length && draft.lines.every((line, i) => {
          const next = candidate.lines[i];
          return line.serviceCode === next.serviceCode && line.charge.start === next.charge.start &&
            line.charge.end === next.charge.end && line.charge.tariff.equals(next.charge.tariff) &&
            line.discount <= next.amount;
        });
        requireInput(compatible, 'ترکیب ردیف‌ها تغییر کرده است. پیش‌نویس را جداگانه بررسی کنید.', 409);
        draft.lines = candidate.lines.map((l, i) => ({ ...l, _id: draft.lines[i]._id, discount: draft.lines[i].discount }));
        draft.sourceHash = candidate.sourceHash;
        await draft.save();
      }
    } catch (error) {
      failures.push(failure(error, { contractId: candidate.contractId, billId: old?._id,
        start: candidate.start, end: candidate.end }));
    }
  }
  const { previewOn, defaultMethod, dueDays, roundingUnit, fingerprint } = preview;
  return finish(batch, failures, { previewOn, defaultMethod, dueDays, roundingUnit, fingerprint });
}

export const chargeOptions = endpoint(async (req, res) => {
  const doc = await SystemSettings.findById('system').select('chargeBilling').lean();
  res.json({ ...chargeDefaults, ...doc?.chargeBilling, dueOn: await defaultDueOn() });
});

async function withOwners(data) {
  const ids = candidates(data).map(c => c.contractor);
  const users = await User.find({ _id: { $in: ids } }).select('name').lean();
  return { ...data, ownerNames: Object.fromEntries(users.map(u => [u._id, u.name])) };
}

export const preview = endpoint(async (req, res) => res.json(await withOwners(await previewCharge(req.body ?? {}))));

export const createBatch = endpoint(async (req, res) => {
  const input = req.body ?? {};
  const { requestId, fingerprint, selectedKeys, title } = input;
  requireInput(requestKey(requestId) && typeof fingerprint === 'string', 'کلید درخواست و اثرانگشت پیش‌نمایش لازم است.');
  ready ??= Promise.all([BillBatch.createIndexes(), Bill.createIndexes()]).catch(e => { ready = null; throw e; });
  await ready;
  const key = { createdBy: req.user._id, requestId };
  const requestHash = digest(Object.keys(input).sort().map(k => [k, input[k]]));
  const previous = await ChargeBillBatch.findOne(key).lean();
  if (previous) {
    requireInput(!previous.deletedAt && previous.requestHash === requestHash, 'کلید درخواست قبلاً استفاده شده است.', 409);
    if (!previous.busyUntil || previous.busyUntil > new Date()) return res.json({ batch: previous });
  }
  const data = await previewCharge(input);
  requireInput(fingerprint === data.fingerprint, 'پیش‌نمایش تغییر کرده است.', 409);
  requireInput(!data.requiresConfirmation || input.confirmWarnings === true, 'تأیید هشدارها لازم است.', 409);
  if (selectedKeys !== undefined) {
    requireInput(Array.isArray(selectedKeys) && selectedKeys.length &&
      candidates(data, selectedKeys).length === selectedKeys.length, 'انتخاب قبض معتبر نیست.');
  }
  requireInput(data.count || data.results.some(r => r.errors.length), 'بازه‌ای برای صدور وجود ندارد.', 409);
  if (input.discounts !== undefined) {
    const chosen = new Map(candidates(data, selectedKeys).map(c => [c.key, c]));
    requireInput(Array.isArray(input.discounts), 'فهرست تخفیف معتبر نیست.');
    for (const row of input.discounts) {
      const candidate = chosen.get(row?.key);
      requireInput(candidate, 'قبض تخفیف معتبر نیست.');
      Object.assign(candidate, applyChargeDiscounts(candidate, row.amounts));
      chosen.delete(row.key);
    }
  }
  let batch;
  if (previous) {
    batch = await ChargeBillBatch.findOneAndUpdate({ ...key, __v: previous.__v, ...idle() },
      { $set: { busyUntil: lease() }, $inc: { __v: 1 } }, { returnDocument: 'after' }).lean();
  } else {
    try {
      batch = await ChargeBillBatch.create({ ...data, ...key, title: title ?? 'شارژ ' + data.periodStart + ' تا ' + data.periodEnd,
        selectedKeys, requestHash, busyUntil: lease() });
    } catch (error) {
      if (error.code !== 11000) throw error;
      const saved = await ChargeBillBatch.findOne({ ...key, requestHash, deletedAt: null }).lean();
      requireInput(saved, conflict, 409);
      return res.json({ batch: saved });
    }
  }
  requireInput(batch, conflict, 409);
  res.status(201).json({ batch: await materialize(batch, data) });
});

export const listBatches = endpoint(async (req, res) => {
  const { type, status } = req.query;
  requireInput((!type || ['water', 'charge'].includes(type)) && (!status || batchStates.includes(status)), 'فیلتر معتبر نیست.');
  const page = pageOf(req);
  const filter = { deletedAt: null, ...(type && { type }), ...(status && { status }) };
  const batches = await BillBatch.find(filter).select('-runs -failures -requestHash -selectedKeys')
    .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean();
  const [stats] = await BillBatch.aggregate([{ $match:filter }, { $group:{
    _id:null, total:{$sum:1}, issuedTotal:{$sum:'$counts.issuedTotal'},
    drafts:{$sum:'$counts.drafts'}, errors:{$sum:'$counts.errors'},
  } }]);
  res.json({ batches, stats, pagination: { page, limit, total: stats?.total ?? 0 } });
});

export const batchDetails = endpoint(async (req, res) => {
  const batch = await load(req.params.id);
  const page = pageOf(req);
  const bills = await Bill.find({ batch: batch._id }).sort({ _id: 1 }).skip((page - 1) * limit).limit(limit).lean();
  if (!batch.busyUntil || batch.busyUntil <= new Date()) Object.assign(batch, await summary(batch));
  const [owners, contracts] = await Promise.all([
    User.find({ _id: { $in: bills.map(b => b.contractor) } }).select('name').lean(),
    Contract.find({ _id: { $in: bills.map(b => b.lines[0].sourceId) } }).select('contractNumber').lean(),
  ]);
  for (const b of bills) {
    b.ownerName = owners.find(u => u._id.equals(b.contractor))?.name;
    b.contractNumber = contracts.find(c => c._id.equals(b.lines[0].sourceId))?.contractNumber;
  }
  res.json({ batch, bills, pagination: { page, limit, total: await Bill.countDocuments({ batch: batch._id }) } });
});

async function lock(batch, version, run) {
  requireInput(batch.type === 'charge' && version === batch.__v, conflict, 409);
  const locked = await BillBatch.findOneAndUpdate({ _id: batch._id, __v: version, ...idle(), deletedAt: null },
    { $inc: { __v: 1, ...(run && { attempts: 1 }) }, $set: { busyUntil: lease(), ...(run && { status: 'issuing' }) },
      ...(run && { $push: { runs: run } }) }, { returnDocument: 'after' }).lean();
  requireInput(locked, conflict, 409);
  return locked;
}

export const deleteBatch = endpoint(async (req, res) => {
  const batch = await lock(await load(req.params.id), req.body?.__v);
  if (await Bill.exists({ batch: batch._id, $or: [{ status: { $ne: 'draft' } }, { issueClaim: { $ne: null } }] })) {
    await finish(batch, batch.failures);
    requireInput(false, 'عملیات دارای سابقه صدور قابل حذف نیست.', 409);
  }
  const at = new Date();
  await Bill.collection.updateMany({ batch: batch._id, status: 'draft', discarded: null },
    { $set: { discarded: { at, by: req.user._id } }, $inc: { __v: 1 } });
  await BillBatch.updateOne({ _id: batch._id, __v: batch.__v }, { $set: { deletedAt: at, deletedBy: req.user._id } });
  res.json({ deleted: true });
});

function selectBills(bills, items) {
  if (!items) return bills.filter(b => b.status === 'draft');
  requireInput(Array.isArray(items) && items.length && new Set(items.map(i => i?.billId)).size === items.length,
    'فهرست قبوض معتبر نیست.');
  const selected = items.map(i => bills.find(b => b._id.equals(i?.billId)));
  requireInput(selected.every(Boolean), 'قبض متعلق به این عملیات نیست.');
  return selected;
}

export const validateBatch = endpoint(async (req, res) => {
  const batch = await load(req.params.id);
  const input = req.body ?? {};
  requireInput(batch.type === 'charge', 'نوع عملیات معتبر نیست.');
  const data = await previewCharge(batch, { batch: batch._id });
  const bills = await Bill.find({ batch: batch._id }).sort({ _id: 1 }).lean();
  const selected = selectBills(bills, input.items);
  const fingerprint = digest([data.fingerprint, bills.map(b => [b._id, b.__v, b.status])]);
  if (input.refresh === true) {
    requireInput(input.items === undefined, 'بازمحاسبه به تأیید پیش‌نمایش کامل عملیات نیاز دارد.');
    requireInput(input.fingerprint === fingerprint && input.confirm === true, 'تأیید بازبینی جدید لازم است.', 409);
    const locked = await lock(batch, input.__v);
    await Bill.recoverChargeClaims(batch.contractIds);
    return res.json({ batch: await materialize(locked, data, true) });
  }
  const fresh = new Map(candidates(data).map(c => [c.key, c]));
  const results = selected.map((bill, i) => ({ billId: bill._id, __v: bill.__v, status: bill.status,
    contractor: bill.contractor, contractId: bill.lines[0].sourceId, start: bill.lines[0].charge.start,
    end: bill.lines.at(-1).charge.end,
    total: bill.total, dueOn: bill.dueOn, error: input.items && input.items[i].__v !== bill.__v
      ? conflict : checkDraft(bill, fresh.get(bill.candidateKey)) }));
  res.json({ results, fingerprint, preview: await withOwners(data), __v: batch.__v });
});

export const issueBatch = endpoint(async (req, res) => {
  const input = req.body ?? {};
  requireInput(input.confirm === true && requestKey(input.requestId), 'تأیید صریح و کلید درخواست لازم است.');
  const single = req.path.startsWith('/bills/');
  const bill = single && isId(req.params.id) && await Bill.findById(req.params.id).lean();
  if (single) requireInput(bill?.batch, 'پیش‌نویس پیدا نشد.', 404);
  const batch = await load(single ? String(bill.batch) : req.params.id);
  const items = single ? [{ billId: req.params.id, __v: input.__v }] : input.items;
  requireInput(Array.isArray(items) && items.length && items.every(i => isId(i?.billId) && Number.isInteger(i.__v)),
    'قبوض و نسخه‌های منتخب را مشخص کنید.');
  const hash = digest([req.user._id, items]);
  const previous = batch.runs.find(r => r.key === input.requestId);
  requireInput(!previous || previous.hash === hash, 'کلید صدور قبلاً استفاده شده است.', 409);
  const selected = selectBills(await Bill.find({ batch: batch._id }).lean(), items);
  const completed = b => ({ billId: b._id, number: b.number, status: b.status });
  if (previous && selected.every(b => b.status !== 'draft')) return res.json({ batch, results: selected.map(completed) });
  const locked = await lock(batch, single || previous ? batch.__v : input.__v,
    { key: input.requestId, hash, by: req.user._id, at: new Date() });
  const failures = batch.failures.filter(e => !selected.some(b => b._id.equals(e.billId)));
  const results = [];
  let finalBatch;
  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    if (!hello.setName) await Bill.recoverChargeClaims(batch.contractIds);
    for (const [i, draft] of selected.entries()) {
      if (draft.status !== 'draft') { results.push(completed(draft)); continue; }
      try {
        requireInput(draft.__v === items[i].__v, conflict, 409);
        const issued = await issueCharge(locked, draft, req.user._id, !!hello.setName);
        results.push(completed(issued));
      } catch (error) {
        const current = await Bill.findById(draft._id).lean();
        if (current && current.status !== 'draft') { results.push(completed(current)); continue; }
        const problem = failure(error, { billId: draft._id, contractId: draft.lines[0].sourceId });
        failures.push(problem);
        results.push({ ...problem, status: 'draft', error: problem.message });
      }
    }
  } finally {
    finalBatch = await finish(locked, failures);
  }
  const retry = results.filter(r => r.error).map(r => r.billId);
  res.status(retry.length === results.length ? 409 : 200).json({ batch: finalBatch, results, retry });
});
