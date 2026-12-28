import Bill from '../models/Bill.js';
import User from '../models/User.js';
import Contract, { contractFields } from '../models/Contract.js';
import WaterSubscription from '../models/WaterSubscription.js';

export function hasContractBills(id) {
  return Bill.exists({ $or: [{ 'lines.contracts': id }, { 'lines.sourceId': id }] });
}

// Temporary adapter for embedded records until the data migration.
const legacySchema = User.schema.clone();
legacySchema.add(contractFields);
const LegacyUser = User.db.model('LegacyUser', legacySchema, 'users');

export function editableUser(user) {
  return user?.get('contractNumber') != null
    ? LegacyUser.hydrate(user.toObject(), { password: 0 })
    : user;
}

export function contractData(source) {
  return Object.fromEntries(Object.keys(contractFields)
    .filter(key => source[key] !== undefined)
    .map(key => [key, source[key]]));
}

export function withContracts(user, contracts) {
  // Hide retired fields from pre-migration records without modifying stored data.
  const result = { ...user, contracts: contracts.map(c => {
    const item = { ...c };
    delete item.isPrimary;
    delete item.ownershipHistory;
    return item;
  }) };
  delete result.hasOneContract;
  delete result.parentContractNumber;
  return result;
}

export async function assertAvailable(number) {
  if (await User.collection.findOne({ contractNumber: number }, { projection: { _id: 1 } })) {
    const error = new Error('شماره قرارداد قبلاً ثبت شده است.');
    error.code = 11000;
    error.keyPattern = { contractNumber: 1 };
    throw error;
  }
}

export async function createAccount(data, input, actor) {
  const user = new User(data);
  if (user.role !== 'contractor') return { user: await user.save(), contracts: [] };
  const rows = Array.isArray(input) ? input : [input];
  if (!rows.length) throw user.invalidate('role', 'حداقل یک قرارداد لازم است.');
  const contracts = rows.map(row => new Contract({
    ...contractData(row ?? {}), user: user._id,
  }));
  await saveInitialContracts(user, contracts, rows, actor);
  return { user, contracts: contracts.map(c => c.toObject()) };
}

export async function saveInitialContracts(user, contracts, rows = [], actor) {
  await user.validate();
  for (const contract of contracts) {
    contract.$locals.actor = actor;
    await contract.validate();
  }
  const numbers = contracts.map(contract => contract.contractNumber);
  if (new Set(numbers).size !== numbers.length) {
    throw user.invalidate('role', 'شماره قراردادها نباید تکراری باشند.');
  }
  const filter = { contractNumber: { $in: numbers } };
  const [legacy, existing] = await Promise.all([
    User.collection.findOne(filter, { projection: { contractNumber: 1 } }),
    Contract.findOne(filter).select('contractNumber').lean(),
  ]);
  if (legacy || existing) {
    const number = (legacy ?? existing).contractNumber;
    throw Object.assign(new Error('شماره قرارداد تکراری است.'), {
      code: 11000, keyPattern: { contractNumber: 1 }, keyValue: { contractNumber: number },
    });
  }
  const subscriptions = contracts.flatMap((contract, index) => {
    const fields = rows[index]?.water?.fields;
    return fields ? [new WaterSubscription({ ...fields, contracts: [contract._id] })] : [];
  });
  // Standalone MongoDB: compensate only writes from this request.
  try {
    await Contract.insertMany(contracts, { ordered: true });
    for (const subscription of subscriptions) await subscription.save();
    await user.save();
  } catch (error) {
    if (!(await User.exists({ _id: user._id, role: 'contractor' }))) {
      if (subscriptions.length) {
        await WaterSubscription.deleteMany({ _id: { $in: subscriptions.map(s => s._id) } });
      }
      await Contract.deleteMany({
        user: user._id, _id: { $in: contracts.map(c => c._id) },
      });
    }
    throw error;
  }
}

export async function addContract(user, data, actor) {
  if (!(await Contract.exists({ user: user._id }))) {
    const error = new Error('ابتدا قرارداد قبلی این حساب باید به ساختار جدید منتقل شود.');
    error.code = 'LEGACY_CONTRACT';
    throw error;
  }
  const contract = new Contract({ ...contractData(data), user: user._id });
  contract.$locals.actor = actor;
  await contract.validate();
  await assertAvailable(contract.contractNumber);
  if (!data.water) return contract.save();
  const subscription = data.water.id
    ? await WaterSubscription.findById(data.water.id)
    : new WaterSubscription(data.water.fields);
  if (!subscription || (data.water.id && !await Contract.exists({
    _id: { $in: subscription.contracts }, user: user._id,
  }))) {
    throw Object.assign(new Error('انشعاب انتخاب‌شده متعلق به این طرف قرارداد نیست.'), { code: 'WATER_CONFLICT' });
  }
  subscription.contracts.push(contract._id);
  await contract.save();
  try {
    await subscription.save();
  } catch (error) {
    // If a write succeeded but the acknowledgement failed, keep its contract.
    if (!await WaterSubscription.exists({ contracts: contract._id })) {
      await Contract.deleteOne({ _id: contract._id, user: user._id, __v: contract.__v });
    }
    throw error;
  }
  return contract;
}

export async function saveAccountAndContract(user, contract) {
  const before = await Contract.findById(contract._id).lean();
  await contract.save();
  try {
    if (user.isModified()) await user.save();
  } catch (error) {
    // Never overwrite another editor's changes during compensation.
    const restored = await Contract.collection.replaceOne(
      { _id: contract._id, __v: contract.__v }, before,
    );
    if (!restored.matchedCount) throw new Error('Concurrent edit during contract rollback');
    throw error;
  }
}
