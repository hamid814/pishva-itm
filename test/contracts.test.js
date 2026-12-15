import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Contract from '../src/models/Contract.js';
import { editableUser, withContracts } from '../src/utils/contracts.js';

test('saving a contractor without a contract fails before inserting the account', async (t) => {
  t.mock.method(Role, 'exists', async () => ({ _id: new mongoose.Types.ObjectId() }));
  t.mock.method(Contract, 'exists', async () => null);
  const insert = t.mock.method(User.collection, 'insertOne', async () => ({}));
  const user = new User({
    name: 'Test', phoneNumber: '09121234567', naturalOrLegal: 'natural',
    nationalId: '1234567891', role: 'contractor', roles: [new mongoose.Types.ObjectId()],
    password: 'test',
  });
  await assert.rejects(user.save(), error => !!error.errors?.roles);
  assert.equal(insert.mock.callCount(), 0);
});

test('contract details are not persisted on new accounts', () => {
  const account = new User({ contractNumber: 23, area: 30, address: 'test' });
  for (const key of ['contractNumber', 'area', 'address', 'calculatedChargeDebt']) {
    assert.equal(account.toObject()[key], undefined);
  }
});

test('contract requires owner, positive integer number, area and valid optional dates', async () => {
  const data = { user: new mongoose.Types.ObjectId(), contractNumber: '۱۲٣', area: 0.1 };
  const valid = new Contract(data);
  await valid.validate();
  assert.equal(valid.contractNumber, 123);
  for (const [area, expected] of [['۱۲٬۵۰۰٫۷۵', 12500.75], ['0.01', 0.01], ['12.', 12], [1.15, 1.15]]) {
    const contract = new Contract({ ...data, area });
    await contract.validate();
    assert.equal(contract.area, expected);
  }
  for (const patch of [
    ...[1.234, '۱۲٫۳۴۵', '12,34', true, '1e3'].map(area => ({ area })),
    { user: null }, { area: 0 }, { contractStartDate: 'invalid' },
    { calculatedChargeDebt: 1.5 }, { latestWaterReading: -1 },
    ...[0, -1, 1.2, true, 'abc', '1e3'].map(contractNumber => ({ contractNumber })),
  ]) {
    await assert.rejects(new Contract({ ...data, ...patch }).validate());
  }
});

test('contracts remain peers and obsolete flags are not exposed', () => {
  const account = { _id: 'owner', hasOneContract: false, parentContractNumber: 10 };
  const list = [{ contractNumber: 11 }, { contractNumber: 10, isPrimary: true, area: 35 }];
  assert.deepEqual(withContracts(account, list), {
    _id: 'owner', contracts: [{ contractNumber: 11 }, { contractNumber: 10, area: 35 }],
  });
  assert.equal(Contract.schema.path('isPrimary'), undefined);
  assert(!Contract.schema.indexes().some(([, opts]) => opts.partialFilterExpression?.isPrimary));
});

test('old contracts stay editable without loading a password', async () => {
  const legacy = editableUser(User.hydrate({
    name: 'Test', phoneNumber: '09121234567', naturalOrLegal: 'natural',
    nationalId: '1234567891', role: 'contractor', contractNumber: 14, area: 20,
  }));
  await legacy.validate();
  assert.equal(legacy.contractNumber, 14);
  legacy.area = 45;
  assert(legacy.isModified('area'));
  legacy.contractNumber = 28;
  assert.equal(legacy.contractNumber, 14);
});
