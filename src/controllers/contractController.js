import mongoose from 'mongoose';
import Contract, { contractFields, DeletedContract, parseArea, parseContractNumber } from '../models/Contract.js';
import WaterSubscription from '../models/WaterSubscription.js';
import { hasPermission, permissions } from '../rbac.js';
import User from '../models/User.js';
import { canManage } from '../utils/userRoles.js';
import { normalizeDigits } from '../utils/normalize.js';
import { isId, tehranToday } from '../utils/subscriptionFields.js';
import { isValidJalaliDate } from '../utils/date.js';
import { hasContractBills } from '../utils/contracts.js';

const editable = ['area', 'address', 'plateNumber', 'businessType', 'contractStartDate', 'contractEndDate'];
const fields = Object.fromEntries(['contractNumber', 'street', 'updatedAt', 'waterReviewRequired', ...editable].map(key => [key, 1]));
const ownerFields = { naturalOrLegal: 1, isActive: 1, name: 1, role: 1, roles: 1, phoneNumber: 1, nationalId: 1 };

export async function checkContractNumber(req, res) {
  const contractNumber = parseContractNumber(req.params.number);
  if (!contractNumber) return res.status(400).json({ message: 'شماره قرارداد معتبر نیست.' });
  const existing = await Contract.exists({ contractNumber }) ||
    await User.collection.findOne({ contractNumber }, { projection: { _id: 1 } });
  return res.json({ available: !existing });
}

export async function listContracts(req, res) {
  const { owner, search = '', naturalOrLegal = '', isActive = '', contractCount = '',
    minArea = '', maxArea = '' } = req.query;
  const min = minArea === '' ? undefined : parseArea(minArea);
  const max = maxArea === '' ? undefined : parseArea(maxArea);
  if (!['', 'natural', 'legal'].includes(naturalOrLegal) ||
      !['', 'true', 'false'].includes(isActive) ||
      !['', 'single', 'multiple'].includes(contractCount) ||
      min === null || max === null || (min !== undefined && max !== undefined && min > max)) {
    return res.status(400).json({ message: 'فیلترهای مالک یا بازه مساحت معتبر نیستند.' });
  }
  const page = Number(req.query.page ?? 1);
  const limit = 10;
  if (!Number.isSafeInteger(page) || page < 1 || typeof search !== 'string' ||
      (owner && !mongoose.isObjectIdOrHexString(owner))) {
    return res.status(400).json({ message: 'فیلتر یا شماره صفحه معتبر نیست.' });
  }
  const ownerId = owner ? new mongoose.Types.ObjectId(owner) : null;
  const term = normalizeDigits(search.trim());
  const pipeline = [
    ...(ownerId ? [{ $match: { user: ownerId } }] : []),
    { $project: { ...fields, user: 1 } },
    { $lookup: {
      from: 'users', localField: 'user', foreignField: '_id',
      pipeline: [{ $project: ownerFields }], as: 'owner',
    } },
    { $unwind: '$owner' },
    // Include embedded records until migration. Project only the fields used here.
    { $unionWith: { coll: 'users', pipeline: [
      { $match: { contractNumber: { $type: 'number' }, ...(ownerId && { _id: ownerId }) } },
      { $project: {
        ...fields, embedded: { $literal: true },
        owner: { _id: '$_id', name: '$name', role: '$role', roles: '$roles',
          naturalOrLegal: '$naturalOrLegal', isActive: '$isActive',
          phoneNumber: '$phoneNumber', nationalId: '$nationalId' },
      } },
    ] } },
  ];
  const filters = {};
  if (naturalOrLegal) filters['owner.naturalOrLegal'] = naturalOrLegal;
  if (isActive) filters['owner.isActive'] = isActive === 'true';
  if (Object.keys(filters).length) pipeline.push({ $match: filters });

  // Count every contract of the owner before narrowing the rows by area or search.
  if (contractCount) {
    pipeline.push(
      { $setWindowFields: {
        partitionBy: '$owner._id',
        output: { ownerTotal: { $count: {} } },
      } },
      { $match: { ownerTotal: contractCount === 'single' ? 1 : { $gt: 1 } } },
      { $unset: 'ownerTotal' },
    );
  }
  if (min !== undefined || max !== undefined) {
    const area = {};
    if (min !== undefined) area.$gte = min;
    if (max !== undefined) area.$lte = max;
    pipeline.push({ $match: { area } });
  }
  if (term) {
    const literal = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\d/g, d => '[' + d + '۰۱۲۳۴۵۶۷۸۹'[d] + '٠١٢٣٤٥٦٧٨٩'[d] + ']'), 'i');
    pipeline.push({ $match: { $or: [
      { 'owner.name': literal }, { 'owner.phoneNumber': literal },
      { 'owner.nationalId': literal }, { contractNumber: parseContractNumber(term) },
    ] } });
  }
  if (req.query.withoutWater === 'true') {
    pipeline.push(
      { $match: { embedded: { $ne: true } } },
      { $lookup: {
        from: 'watersubscriptions', localField: '_id', foreignField: 'contracts',
        pipeline: [{ $project: { _id: 1 } }], as: 'water',
      } },
      { $match: { 'water.0': { $exists: false } } },
      { $unset: 'water' },
    );
  }
  pipeline.push({ $facet: {
    items: [{ $sort: { contractNumber: 1 } }, { $skip: (page - 1) * limit }, { $limit: limit }],
    count: [{ $count: 'total' }],
  } });
  const [{ items, count }] = await Contract.aggregate(pipeline);
  const total = count[0]?.total ?? 0;
  const contracts = items.map(({ owner, embedded, ...contract }) => {
    if (req.route?.path === '/charge/contracts') return {
      _id: contract._id, contractNumber: contract.contractNumber, owner: owner.name,
      area: contract.area, contractStartDate: contract.contractStartDate, contractEndDate: contract.contractEndDate,
      embedded: !!embedded,
    };
    const canEdit = canManage(req.actorRoles, owner, req.roleCatalog, 'update');
    return {
      ...contract, owner: { id: owner._id, name: owner.name }, canEdit,
      canTransfer: !embedded && canEdit && hasPermission(req.actorRoles, permissions.transferContracts),
      canDelete: canEdit && hasPermission(req.actorRoles, permissions.deleteContracts),
      canAdd: !embedded && canEdit && canManage(req.actorRoles, owner, req.roleCatalog, 'create'),
    };
  });
  res.json({ contracts, pagination: { page, total, totalPages: Math.ceil(total / limit) } });
}

export async function deleteContract(req, res) {
  const contractNumber = parseContractNumber(req.params.number);
  const { id, updatedAt } = req.body ?? {};
  if (!contractNumber || typeof id !== 'string' || !mongoose.isObjectIdOrHexString(id)) {
    return res.status(400).json({ message: 'مشخصات قرارداد معتبر نیست.' });
  }
  const _id = new mongoose.Types.ObjectId(id);
  const stored = await Contract.findOne({ _id, contractNumber }).lean();
  const legacy = stored ? null : await User.collection.findOne({ _id, contractNumber },
    { projection: { ...Object.fromEntries(Object.keys(contractFields).map(k => [k, 1])), updatedAt: 1 } });
  const row = stored ?? legacy;
  if (!row) return res.status(404).json({ message: 'قرارداد پیدا نشد.' });
  const owner = await User.findById(stored?.user ?? _id).lean();
  if (!owner || !canManage(req.actorRoles, owner, req.roleCatalog, 'update')) {
    return res.status(403).json({ message: 'اجازه حذف قرارداد این کاربر را ندارید.' });
  }
  const conflict = message => res.status(409).json({ message });
  const stale = () => conflict('قرارداد تغییر کرده است. فهرست را به‌روز کنید.');
  if (updatedAt !== row.updatedAt?.toISOString()) return stale();
  if (row.ownershipHistory?.length > 1) return conflict('قرارداد دارای سابقه انتقال قابل حذف نیست.');
  if (row.calculatedChargeDebt || row.calculatedWaterBillDebt || row.waterBranchSize ||
      row.latestWaterReading != null || row.latestWaterReadingAt || row.latestWaterCounterState ||
      row.temporaryExitPermit || row.hasExitPermit === false) {
    return conflict('قرارداد دارای سابقه آب، بدهی یا محدودیت خروج قابل حذف نیست.');
  }
  if (await WaterSubscription.exists({ contracts: _id })) {
    return conflict('ابتدا وضعیت انشعاب آب متصل به قرارداد را بررسی کنید.');
  }
  if (await hasContractBills(_id)) {
    return conflict('قرارداد دارای سابقه قبض قابل حذف نیست.');
  }
  const archive = await DeletedContract.create({ contract: { ...row, user: owner._id },
    embedded: !!legacy, deletedBy: req.user._id });
  const filter = { _id, contractNumber, updatedAt: row.updatedAt ?? null };
  const removed = stored
    ? (await Contract.deleteOne({ ...filter, user: owner._id, __v: stored.__v })).deletedCount
    : (await User.collection.updateOne(filter, {
      $unset: Object.fromEntries(Object.keys(contractFields).map(k => [k, ''])),
      $set: { updatedAt: new Date() }, $inc: { __v: 1 },
    })).modifiedCount;
  if (!removed) {
    await DeletedContract.deleteOne({ _id: archive._id });
    return stale();
  }
  const remaining = await Contract.exists({ user: owner._id }) ||
    await User.collection.findOne({ _id: owner._id, contractNumber: { $type: 'number' } }, { projection: { _id: 1 } });
  res.json({ contractNumber, last: !remaining });
}

export async function ownershipHistory(req, res) {
  const contractNumber = parseContractNumber(req.params.number);
  const contract = contractNumber && await Contract.findOne({ contractNumber })
    .select('ownershipHistory contractEndDate').populate('ownershipHistory.owner ownershipHistory.registeredBy', 'name').lean();
  if (!contract) return res.status(404).json({ message: 'قرارداد پیدا نشد.' });
  res.json(contract);
}

export async function transferContract(req, res) {
  if (!hasPermission(req.actorRoles, permissions.transferContracts)) return res.sendStatus(403);
  const contractNumber = parseContractNumber(req.params.number);
  const { newOwnerId, transferDate, updatedAt } = req.body ?? {};
  const date = typeof transferDate === 'string' && normalizeDigits(transferDate).trim();
  if (!contractNumber || !isId(newOwnerId) || !date || !isValidJalaliDate(date) ||
      date > tehranToday() || typeof updatedAt !== 'string') {
    return res.status(400).json({ message: 'مالک، تاریخ انتقال یا زمان آخرین ویرایش معتبر نیست.' });
  }
  const contract = await Contract.findOne({ contractNumber });
  if (!contract) return res.sendStatus(404);
  const stale = () => res.status(409).json({ message: 'قرارداد تغییر کرده است. دوباره بررسی کنید.' });
  if (updatedAt !== contract.updatedAt?.toISOString()) return stale();
  const [previous, next] = await Promise.all([User.findById(contract.user), User.findById(newOwnerId)]);
  if (!previous || next?.role !== 'contractor' ||
      ![previous, next].every(user => canManage(req.actorRoles, user, req.roleCatalog, 'update'))) {
    return res.status(403).json({ message: 'مالک یا مجوز مدیریت طرفین انتقال معتبر نیست.' });
  }
  if (!contract.ownershipHistory.length) {
    return res.status(409).json({ message: 'ابتدا تاریخ شروع و مالکیت اولیه را بررسی کنید.' });
  }
  const water = !!await WaterSubscription.exists({ contracts: contract._id });
  if (!contract.transferTo(next._id, date, req.user._id, water)) {
    return res.status(400).json({ message: 'مالک باید متفاوت و تاریخ انتقال در بازه معتبر قرارداد و پس از شروع مالکیت باشد.' });
  }
  try {
    await contract.save();
  } catch (error) {
    if (error.name === 'VersionError') return stale();
    if (error.name === 'ValidationError') return res.status(400).json({ message: 'تاریخچه مالکیت معتبر نیست.' });
    throw error;
  }
  return res.json({ contractNumber, updatedAt: contract.updatedAt,
    ownershipHistory: contract.ownershipHistory, waterReviewRequired: !!contract.waterReviewRequired });
}

export async function updateContract(req, res) {
  const contractNumber = parseContractNumber(req.params.number);
  const changes = req.body ?? {};
  if (!contractNumber || !Object.keys(changes).length ||
      Object.keys(changes).some(key => !editable.includes(key))) {
    return res.status(400).json({ message: 'فقط مشخصات قابل ویرایش قرارداد را ارسال کنید.' });
  }
  if (Object.entries(changes).some(([field, value]) => field === 'area'
    ? parseArea(value) === null
    : typeof value !== 'string' && !(field === 'contractEndDate' && value === null))) {
    return res.status(400).json({ message: 'مشخصات قرارداد معتبر نیست.' });
  }
  const stored = await Contract.findOne({ contractNumber });
  const owner = stored ? await User.findById(stored.user) : await User.findOne({ contractNumber });
  if (!owner) return res.status(404).json({ message: 'قرارداد یا مالک آن پیدا نشد.' });
  if (!canManage(req.actorRoles, owner, req.roleCatalog, 'update')) {
    return res.status(403).json({ message: 'اجازه ویرایش این قرارداد را ندارید.' });
  }
  const contract = stored ?? new Contract({
    user: owner._id, contractNumber, area: owner.get('area'),
    contractStartDate: owner.get('contractStartDate'), contractEndDate: owner.get('contractEndDate'),
  });
  contract.$locals.actor = req.user?._id;
  contract.set(changes);
  if ('area' in changes && contract.isModified('area') &&
      await hasContractBills(stored?._id ?? owner._id)) {
    return res.status(409).json({ message: 'اصلاح مساحت پس از صدور قبض نیازمند بررسی است.' });
  }
  try {
    if (stored) {
      await contract.save();
    } else {
      await contract.validate();
      const patch = Object.fromEntries(Object.keys(changes).map(key => [key, contract.get(key)]));
      const result = await User.collection.updateOne(
        { _id: owner._id, contractNumber }, { $set: { ...patch, updatedAt: new Date() } },
      );
      if (!result.matchedCount) return res.status(409).json({ message: 'قرارداد تغییر کرده است.' });
    }
    return res.json({ ok: true });
  } catch (error) {
    if (error.name === 'ValidationError') {
      return res.status(400).json({ message: 'مساحت یا تاریخ شمسی قرارداد معتبر نیست.' });
    }
    if (error.name === 'VersionError') return res.status(409).json({ message: 'قرارداد تغییر کرده است.' });
    throw error;
  }
}
