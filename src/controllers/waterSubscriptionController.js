import mongoose from 'mongoose';
import WaterSubscription from '../models/WaterSubscription.js';
import DeletedWaterSubscription from '../models/DeletedWaterSubscription.js';
import WaterReading from '../models/WaterReading.js';
import Bill from '../models/Bill.js';
import Street from '../models/Street.js';
import { parseContractNumber } from '../models/Contract.js';
import { normalizeDigits } from '../utils/normalize.js';
import { formatJalaliDate } from '../utils/date.js';
import { isId, parseDate, subscriptionFields, visitDate } from '../utils/subscriptionFields.js';

const objectId = value => new mongoose.Types.ObjectId(value);
const notFound = res => res.status(404).json({ message: 'انشعاب پیدا نشد.' });
const invalidId = res => res.status(400).json({ message: 'شناسه انشعاب معتبر نیست.' });
const pageSize = 10;

// Keep shared branches as one row. Restrict joins to fields needed by field staff.
function contractAndOwner() {
  return [
    { $lookup: {
      from: 'contracts', localField: 'contracts', foreignField: '_id', as: 'contracts',
      pipeline: [
        { $project: { contractNumber: 1, plateNumber: 1, address: 1, user: 1, waterReviewRequired: 1 } },
        { $sort: { contractNumber: 1 } },
      ],
    } },
    { $lookup: {
      from: 'users', localField: 'contracts.user', foreignField: '_id', as: 'owner',
      pipeline: [{ $project: { name: 1 } }],
    } },
  ];
}

function details() {
  return [
    ...contractAndOwner(),
    { $lookup: {
      from: 'streets', localField: 'street', foreignField: '_id', as: 'street',
      pipeline: [{ $project: { name: 1, readingOrder: 1 } }],
    } },
    { $set: {
      street: { $first: '$street' },
      owner: { $cond: [{ $eq: [{ $size: '$owner' }, 1] }, { $first: '$owner' }, null] },
      waterReviewRequired: { $or: [
        { $gt: [{ $size: '$owner' }, 1] }, { $in: [true, '$contracts.waterReviewRequired'] },
      ] },
      lastConnection: { $reduce: {
        input: '$connectionHistory', initialValue: null,
        in: { $cond: [{ $or: [{ $eq: ['$$value', null] }, { $gte: ['$$this.date', '$$value.date'] }] },
          '$$this', '$$value'] },
      } },
    } },
    { $set: { connectionStatus: { $ifNull: ['$lastConnection.status', null] } } },
    { $unset: ['lastConnection', 'contracts.user', '__v', 'billedPeriods'] },
  ];
}

export async function getReadingOrder(req, res) {
  const { street } = req.params;
  if (!isId(street)) return res.status(400).json({ message: 'شناسه خیابان معتبر نیست.' });
  if (!await Street.exists({ _id: street })) return res.status(404).json({ message: 'خیابان پیدا نشد.' });
  const subscriptions = await WaterSubscription.aggregate([
    { $match: { street: objectId(street) } },
    { $sort: { readingOrder: 1, _id: 1 } },
    { $project: { contracts: 1, readingOrder: 1, meterSerialNumber: 1 } },
    ...contractAndOwner(),
    { $project: {
      'contracts.contractNumber': 1, 'contracts.plateNumber': 1,
      owner: { $first: '$owner.name' }, readingOrder: 1, meterSerialNumber: 1,
    } },
  ]);
  return res.json({ subscriptions });
}

export async function saveReadingOrder(req, res) {
  const { street } = req.params;
  const { items } = req.body ?? {};
  if (!isId(street) || !Array.isArray(items) || !items.length ||
      items.some(item => !isId(item?.id) || !Number.isSafeInteger(item.readingOrder) || item.readingOrder < 1) ||
      new Set(items.map(item => item.id)).size !== items.length) {
    return res.status(400).json({ message: 'فهرست ترتیب بازدید معتبر نیست.' });
  }
  const current = await WaterSubscription.find({ street }).select('readingOrder __v').sort({ _id: 1 }).lean();
  const desired = new Map(items.map((item, index) => [item.id, { before: item.readingOrder, after: index + 1 }]));
  const conflict = () => res.status(409).json({ message: 'فهرست یا ترتیب بازدید تغییر کرده است. فهرست را دوباره دریافت کنید.' });
  if (current.length !== items.length ||
      current.some(row => desired.get(String(row._id))?.before !== row.readingOrder)) return conflict();

  // Standalone MongoDB: compensate only our own writes, without replacing concurrent edits.
  const undo = [];
  try {
    for (const { _id, readingOrder, __v } of current) {
      const { after } = desired.get(String(_id));
      if (readingOrder === after) continue;
      const result = await WaterSubscription.updateOne(
        { _id, street, readingOrder, __v }, { $set: { readingOrder: after }, $inc: { __v: 1 } },
      );
      if (!result.matchedCount) {
        if (undo.length) await WaterSubscription.bulkWrite(undo);
        return conflict();
      }
      undo.push({ updateOne: {
        filter: { _id, street, readingOrder: after, __v: __v + 1 },
        update: { $set: { readingOrder }, $inc: { __v: 1 } },
      } });
    }
  } catch (error) {
    if (undo.length) await WaterSubscription.bulkWrite(undo);
    throw error;
  }
  return res.json({ updated: undo.length });
}

function serialize(subscription) {
  if (subscription.meterInstallationDate) {
    subscription.meterInstallationDate = formatJalaliDate(subscription.meterInstallationDate);
  }
  return subscription;
}

export async function getSubscription(req, res) {
  if (!isId(req.params.id)) return invalidId(res);
  const [subscription] = await WaterSubscription.aggregate([
    { $match: { _id: objectId(req.params.id) } }, ...details(),
    { $lookup: {
      from: 'users', localField: 'connectionHistory.createdBy', foreignField: '_id', as: 'operators',
      pipeline: [{ $project: { name: 1 } }],
    } },
  ]);
  if (!subscription) return notFound(res);
  const names = new Map(subscription.operators.map(user => [String(user._id), user.name]));
  delete subscription.operators;
  for (const entry of subscription.connectionHistory ?? []) {
    entry.createdByName = names.get(String(entry.createdBy)) ?? null;
    entry.date = formatJalaliDate(entry.date);
  }
  for (const event of subscription.events ?? []) event.date = formatJalaliDate(event.date);
  return res.json({ subscription: serialize(subscription) });
}

// Append atomically and invalidate stale edits that use optimistic concurrency.
async function appendHistory(id, field, entries, res) {
  const result = await WaterSubscription.updateOne(
    { _id: id },
    { $push: { [field]: { $each: entries } }, $inc: { __v: 1 } },
    { runValidators: true },
  );
  if (!result.matchedCount) return notFound(res);
  return res.status(201).json({ added: entries.length });
}

export async function addEvents(req, res) {
  if (!isId(req.params.id)) return invalidId(res);
  const events = req.body?.events;
  if (!Array.isArray(events) || !events.length) {
    return res.status(400).json({ message: 'حداقل یک رویداد وارد کنید.' });
  }
  const entries = [];
  for (const event of events) {
    const date = parseDate(event?.date);
    if (!date || typeof event.description !== 'string' || !event.description.trim()) {
      return res.status(400).json({ message: 'تاریخ شمسی معتبر و شرح برای هر رویداد لازم است.' });
    }
    entries.push({ date, description: event.description.trim() });
  }
  return appendHistory(req.params.id, 'events', entries, res);
}

export async function addConnection(req, res) {
  if (!isId(req.params.id)) return invalidId(res);
  const { status, description = '' } = req.body ?? {};
  const date = visitDate(req.body?.date);
  if (!date ||
      !['connected', 'disconnected'].includes(status) || typeof description !== 'string') {
    return res.status(400).json({ message: 'وضعیت یا تاریخ قطع و وصل معتبر نیست. تاریخ آینده مجاز نیست.' });
  }
  const entry = { status, date, description: description.trim(), createdBy: req.user._id, createdAt: new Date() };
  return appendHistory(req.params.id, 'connectionHistory', [entry], res);
}

export async function listSubscriptions(req, res) {
  const { search = '', page = '1', street, contract, owner, meterType, meterStatus, connectionStatus } = req.query;
  const number = typeof page === 'string' ? parseContractNumber(page) : null;
  if (!number || !Number.isSafeInteger(number * pageSize) ||
      typeof search !== 'string' || search.length > 150 ||
      (street && !isId(street)) || (contract && !isId(contract)) || (owner !== undefined && !isId(owner)) ||
      (meterType && !['normal', 'smart'].includes(meterType)) ||
      (meterStatus && !WaterSubscription.schema.path('latestMeterStatus').enumValues.includes(meterStatus)) ||
      (connectionStatus && !['connected', 'disconnected'].includes(connectionStatus))) {
    return res.status(400).json({ message: 'فیلتر یا شماره صفحه معتبر نیست.' });
  }
  const match = {};
  if (street) match.street = objectId(street);
  if (contract) match.contracts = objectId(contract);
  if (meterType) match.meterType = meterType;
  if (meterStatus) match.latestMeterStatus = meterStatus;
  const pipeline = [{ $match: match }, ...details(), { $unset: ['events', 'connectionHistory'] }];
  if (owner) pipeline.push({ $match: { 'owner._id': objectId(owner) } });
  if (connectionStatus) pipeline.push({ $match: { connectionStatus } });
  const term = normalizeDigits(search.trim());
  if (term) {
    const literal = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\d/g, d => '[' + d + '۰۱۲۳۴۵۶۷۸۹'[d] + '٠١٢٣٤٥٦٧٨٩'[d] + ']'), 'i');
    const alternatives = [{ 'owner.name': literal }, { 'contracts.plateNumber': literal },
      { meterSerialNumber: literal }];
    const contractNumber = parseContractNumber(term);
    if (contractNumber) alternatives.push({ 'contracts.contractNumber': contractNumber });
    pipeline.push({ $match: { $or: alternatives } });
  }
  pipeline.push({ $facet: {
    items: [
      { $sort: { 'street.readingOrder': 1, 'street._id': 1, readingOrder: 1, _id: 1 } },
      { $skip: (number - 1) * pageSize }, { $limit: pageSize },
    ],
    count: [{ $count: 'total' }],
  } });
  const [{ items, count }] = await WaterSubscription.aggregate(pipeline);
  const total = count[0]?.total ?? 0;
  res.json({ subscriptions: items.map(serialize), pagination: { page: number, total, totalPages: Math.ceil(total / pageSize) } });
}

export async function deleteSubscription(req, res) {
  if (!req.actorRoles.some(r => r.isActive && r.code === 'superuser')) {
    return res.status(403).json({ message: 'فقط سوپریوزر اجازه حذف انشعاب دارد.' });
  }
  const { id } = req.params;
  if (!isId(id)) return invalidId(res);
  const branch = await WaterSubscription.findById(id).select('+billedPeriods').lean();
  if (!branch) return notFound(res);
  const conflict = () => res.status(409).json({ message: 'انشعاب تغییر کرده است. فهرست را به‌روز کنید.' });
  if (req.body?.updatedAt !== branch.updatedAt?.toISOString()) return conflict();
  if (branch.billedPeriods?.length || await Bill.exists({ 'lines.sourceId': id })) {
    return res.status(409).json({ message: 'انشعاب دارای سابقه قبض قابل حذف نیست.' });
  }
  if (await WaterReading.exists({ subscription: id })) {
    return res.status(409).json({ message: 'انشعاب دارای سابقه بازدید یا قرائت قابل حذف نیست.' });
  }
  // Archive first so a standalone MongoDB failure cannot lose the original record.
  const archive = await DeletedWaterSubscription.create({ subscription: branch, deletedBy: req.user._id });
  const result = await WaterSubscription.deleteOne({ _id: id, __v: branch.__v, updatedAt: branch.updatedAt });
  if (!result.deletedCount) {
    await DeletedWaterSubscription.deleteOne({ _id: archive._id });
    return conflict();
  }
  res.json({ id });
}

export async function saveSubscription(req, res) {
  const { id } = req.params;
  if (id && !isId(id)) return invalidId(res);
  const fields = subscriptionFields(req.body);
  if (!fields) return res.status(400).json({ message: 'مشخصات ارسالی انشعاب معتبر نیست.' });
  const subscription = id ? await WaterSubscription.findById(id) : new WaterSubscription();
  if (!subscription) return notFound(res);
  subscription.set(fields);
  try {
    await subscription.save();
    return res.status(id ? 200 : 201).json({ id: subscription._id });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'حداقل یکی از قراردادها قبلاً به انشعاب دیگری متصل شده است.' });
    }
    if (error.name === 'VersionError') {
      return res.status(409).json({ message: 'انشعاب تغییر کرده است. اطلاعات را دوباره دریافت کنید.' });
    }
    if (error.name === 'ValidationError') {
      const message = error.errors.contracts?.message ?? error.errors.street?.message;
      return res.status(400).json({
        message: message && /[آ-ی]/.test(message) ? message : 'مشخصات انشعاب یا کنتور ناقص یا نامعتبر است.',
      });
    }
    throw error;
  }
}
