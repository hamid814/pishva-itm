import User from '../models/User.js';
import Contract, { contractFields } from '../models/Contract.js';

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

export async function createAccount(data, input) {
  const user = new User(data);
  if (user.role !== 'contractor') return { user: await user.save(), contracts: [] };
  const rows = Array.isArray(input) ? input : [input];
  if (!rows.length) throw user.invalidate('role', 'حداقل یک قرارداد لازم است.');
  const contracts = rows.map(row => new Contract({
    ...contractData(row ?? {}), user: user._id,
  }));
  await saveInitialContracts(user, contracts);
  return { user, contracts: contracts.map(c => c.toObject()) };
}

export function saveWithFirstContract(user, contract) {
  return saveInitialContracts(user, [contract]);
}

async function saveInitialContracts(user, contracts) {
  await user.validate();
  for (const contract of contracts) await contract.validate();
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
  // Standalone MongoDB: compensate only writes from this request.
  try {
    await Contract.insertMany(contracts, { ordered: true });
    await user.save();
  } catch (error) {
    if (!(await User.exists({ _id: user._id, role: 'contractor' }))) {
      await Contract.deleteMany({
        user: user._id, _id: { $in: contracts.map(c => c._id) },
      });
    }
    throw error;
  }
}

export async function addContract(user, data) {
  if (!(await Contract.exists({ user: user._id }))) {
    const error = new Error('ابتدا قرارداد قبلی این حساب باید به ساختار جدید منتقل شود.');
    error.code = 'LEGACY_CONTRACT';
    throw error;
  }
  const contract = new Contract({ ...contractData(data), user: user._id });
  await contract.validate();
  await assertAvailable(contract.contractNumber);
  return contract.save();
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
