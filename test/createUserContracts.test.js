import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { createUser, getUsers, updateUser } from '../src/controllers/userController.js';
import { defaultRoles } from '../src/rbac.js';
import User from '../src/models/User.js';
import Contract from '../src/models/Contract.js';

const catalog = defaultRoles.map(role => ({
  ...role, _id: new mongoose.Types.ObjectId(), isActive: true,
}));
const first = { contractNumber: '۱۰۱', area: 20 };
const second = { contractNumber: 102, area: 12.5, contractStartDate: '۱۴۰۴-۰۱-۰۲' };

async function submit(contracts, roles = ['contractor']) {
  const req = {
    actorRoles: catalog.filter(r => r.code === 'superuser'), roleCatalog: catalog,
    body: {
      name: 'Test', title: 'Test', phoneNumber: '09121234567', password: 'test',
      nationalId: '1234567891', naturalOrLegal: 'natural', roles, contracts,
    },
  };
  const res = {
    status(code) { this.code = code; return this; },
    json(data) { this.data = data; },
  };
  await createUser(req, res);
  return res;
}

test('invalid batches stop before writing or looking up the user', async t => {
  const lookup = t.mock.method(User, 'findOne', async () => ({}));
  for (const contracts of [[], [first, null], [first, { ...second, contractNumber: 101 }],
    [first, { ...second, area: 0 }], [first, { ...second, contractStartDate: '1404-13-01' }]]) {
    assert.equal((await submit(contracts)).code, 400);
  }
  assert.equal((await submit([first], ['employee'])).code, 400);
  assert.equal(lookup.mock.callCount(), 0);
});

test('multiple contracts use one owner and only allowed input fields', async t => {
  t.mock.method(User, 'findOne', async () => null);
  t.mock.method(User.collection, 'findOne', async () => null);
  t.mock.method(Contract.collection, 'findOne', async () => null);
  t.mock.method(Contract, 'insertMany', async rows => rows);
  t.mock.method(User.prototype, 'save', async function () { return this; });
  const res = await submit([first, { ...second, user: 'other', calculatedChargeDebt: 123 }]);
  assert.equal(res.code, 201);
  const { user } = res.data;
  assert.deepEqual(user.contracts.map(c => c.contractNumber), [101, 102]);
  assert(user.contracts.every(c => c.user.equals(user._id)));
  assert.equal(user.contracts[1].contractStartDate, '1404-01-02');
  assert.equal(user.contracts[1].calculatedChargeDebt, 0);
  assert.equal(user.password, undefined);
});

test('partial insert failure only cleans up IDs from the current batch', async t => {
  t.mock.method(User, 'findOne', async () => null);
  t.mock.method(User.collection, 'findOne', async () => null);
  t.mock.method(Contract.collection, 'findOne', async () => null);
  t.mock.method(User, 'exists', async () => null);
  const cleanup = t.mock.method(Contract, 'deleteMany', async () => ({}));
  const insert = t.mock.method(Contract, 'insertMany', async () => {
    throw Object.assign(new Error('duplicate'), { code: 11000, keyPattern: { contractNumber: 1 } });
  });
  assert.equal((await submit([first, second])).code, 409);
  const rows = insert.mock.calls[0].arguments[0];
  assert.deepEqual(cleanup.mock.calls[0].arguments[0], {
    user: rows[0].user, _id: { $in: rows.map(row => row._id) },
  });
});

test('adding contractor role validates all rows before saving the existing account', async t => {
  const id = new mongoose.Types.ObjectId();
  t.mock.method(User, 'findById', async () => User.hydrate({
    _id: id, role: 'employee', roles: [catalog.find(r => r.code === 'employee')._id],
    name: 'Test', title: 'Test', phoneNumber: '09121234567', password: 'test',
    nationalId: '1234567891', naturalOrLegal: 'natural',
  }));
  t.mock.method(Contract, 'find', () => ({ sort: async () => [] }));
  t.mock.method(User.collection, 'findOne', async () => null);
  t.mock.method(Contract.collection, 'findOne', async () => null);
  const insert = t.mock.method(Contract, 'insertMany', async rows => rows);
  const save = t.mock.method(User.prototype, 'save', async function () { return this; });
  async function convert(fields) {
    const res = {
      status(code) { this.code = code; return this; },
      json(data) { this.data = data; },
    };
    await updateUser({
      params: { id: String(id) }, roleCatalog: catalog,
      actorRoles: catalog.filter(r => r.code === 'superuser'),
      body: { roles: ['employee', 'contractor'], ...fields },
    }, res);
    return res;
  }
  for (const contracts of [[], [first, first], [first, { ...second, area: 0 }]]) {
    assert.equal((await convert({ contracts })).code, 400);
  }
  assert.equal(insert.mock.callCount(), 0);
  assert.equal(save.mock.callCount(), 0);
  const result = await convert({ contracts: [first, second] });
  assert.equal(result.code, 200, result.data.message);
  assert.deepEqual(result.data.user.contracts.map(c => c.contractNumber), [101, 102]);
  assert(result.data.user.contracts.every(c => c.user.equals(id)));
  assert(result.data.user.roles.includes('employee'));
  assert(result.data.user.roles.includes('contractor'));
  assert.equal(save.mock.callCount(), 1);
  assert.equal((await convert(first)).code, 200);
});

test('owner search allows adding only for manageable owners with separate contracts', async t => {
  const role = catalog.find(r => r.code === 'contractor');
  const users = [1, 2].map(() => ({
    _id: new mongoose.Types.ObjectId(), role: role.code, roles: [role._id],
  }));
  users[1].contractNumber = 103;
  const query = {
    select() { return this; }, sort() { return this; }, skip() { return this; },
    limit() { return this; }, lean: async () => users,
  };
  t.mock.method(User, 'find', () => query);
  t.mock.method(User, 'countDocuments', async () => users.length);
  t.mock.method(Contract, 'find', () => ({
    sort() { return this; },
    lean: async () => [first, second].map(row => ({ ...row, user: users[0]._id })),
  }));
  for (const allowed of [true, false]) {
    const res = {
      status(code) { this.code = code; return this; },
      json(data) { this.data = data; },
    };
    await getUsers({
      actorRoles: allowed ? catalog.filter(r => r.code === 'superuser') : [],
      roleCatalog: catalog, query: { role: role.code, search: 'test' },
    }, res);
    assert.equal(res.code, 200);
    assert.deepEqual(res.data.users.map(user => user.canAddContract), [allowed, false]);
  }
});
