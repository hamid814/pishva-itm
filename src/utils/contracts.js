import User from '../models/User.js';
import Contract, { contractFields } from '../models/Contract.js';

// Temporary adapter for embedded records until the data migration.
const legacySchema = User.schema.clone();
legacySchema.add({ ...contractFields, hasOneContract: Boolean, parentContractNumber: Number });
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
  const primary = contracts.find(c => c.isPrimary);
  if (!primary) return { ...user, contracts };
  return {
    ...user, ...contractData(primary), contracts,
    hasOneContract: contracts.length === 1,
    parentContractNumber: contracts.length > 1 ? primary.contractNumber : undefined,
  };
}

export async function assertAvailable(number) {
  if (await User.collection.findOne({ contractNumber: number }, { projection: { _id: 1 } })) {
    const error = new Error('شماره قرارداد قبلاً ثبت شده است.');
    error.code = 11000;
    error.keyPattern = { contractNumber: 1 };
    throw error;
  }
}

export async function createAccount(data, firstContract) {
  const user = new User(data);
  if (user.role !== 'contractor') return { user: await user.save(), contracts: [] };
  const primary = new Contract({
    ...contractData(firstContract ?? {}), user: user._id, isPrimary: true,
  });
  await saveWithFirstContract(user, primary);
  return { user, contracts: [primary.toObject()] };
}

export async function saveWithFirstContract(user, primary) {
  await Promise.all([user.validate(), primary.validate()]);
  await assertAvailable(primary.contractNumber);
  // Standalone MongoDB: persist the contract before granting the role.
  await primary.save();
  try {
    await user.save();
  } catch (error) {
    if (!(await User.exists({ _id: user._id, role: 'contractor' }))) {
      await Contract.deleteOne({ _id: primary._id, user: user._id });
    }
    throw error;
  }
}

export async function addContract(user, data) {
  if (!(await Contract.exists({ user: user._id, isPrimary: true }))) {
    const error = new Error('ابتدا قرارداد اصلی این حساب باید به ساختار جدید منتقل شود.');
    error.code = 'PRIMARY_REQUIRED';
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
