import mongoose from 'mongoose';
import Contract, { parseContractNumber } from '../models/Contract.js';
import User from '../models/User.js';
import { canManage } from '../utils/userRoles.js';
import { normalizeDigits } from '../utils/normalize.js';

const editable = ['area', 'address', 'plateNumber', 'businessType', 'contractStartDate'];
const fields = Object.fromEntries(['contractNumber', ...editable].map(key => [key, 1]));
const ownerFields = { name: 1, role: 1, roles: 1, phoneNumber: 1, nationalId: 1 };

export async function listContracts(req, res) {
  const { owner, search = '' } = req.query;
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
          phoneNumber: '$phoneNumber', nationalId: '$nationalId' },
      } },
    ] } },
  ];
  if (term) {
    const literal = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\d/g, d => '[' + d + '۰۱۲۳۴۵۶۷۸۹'[d] + '٠١٢٣٤٥٦٧٨٩'[d] + ']'), 'i');
    pipeline.push({ $match: { $or: [
      { 'owner.name': literal }, { 'owner.phoneNumber': literal },
      { 'owner.nationalId': literal }, { contractNumber: parseContractNumber(term) },
    ] } });
  }
  pipeline.push({ $facet: {
    items: [{ $sort: { contractNumber: 1 } }, { $skip: (page - 1) * limit }, { $limit: limit }],
    count: [{ $count: 'total' }],
  } });
  const [{ items, count }] = await Contract.aggregate(pipeline);
  const total = count[0]?.total ?? 0;
  const contracts = items.map(({ owner, embedded, ...contract }) => {
    const canEdit = canManage(req.actorRoles, owner, req.roleCatalog, 'update');
    return {
      ...contract, owner: { id: owner._id, name: owner.name }, canEdit,
      canAdd: !embedded && canEdit && canManage(req.actorRoles, owner, req.roleCatalog, 'create'),
    };
  });
  res.json({ contracts, pagination: { page, total, totalPages: Math.ceil(total / limit) } });
}

export async function updateContract(req, res) {
  const contractNumber = parseContractNumber(req.params.number);
  const changes = req.body ?? {};
  if (!contractNumber || !Object.keys(changes).length ||
      Object.keys(changes).some(key => !editable.includes(key))) {
    return res.status(400).json({ message: 'فقط مشخصات قابل ویرایش قرارداد را ارسال کنید.' });
  }
  if (Object.entries(changes).some(([field, value]) => field === 'area'
    ? !['number', 'string'].includes(typeof value) || !Number.isFinite(Number(value)) || Number(value) < 0.01
    : typeof value !== 'string')) {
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
  });
  contract.set(changes);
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
