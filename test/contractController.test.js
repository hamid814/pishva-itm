import assert from 'node:assert/strict';
import test from 'node:test';
import { checkContractNumber, listContracts, updateContract } from '../src/controllers/contractController.js';
import Contract from '../src/models/Contract.js';
import User from '../src/models/User.js';
import { defaultRoles, permissions } from '../src/rbac.js';

const catalog = defaultRoles.map((role, i) => ({ ...role, _id: String(i), isActive: true }));
const req = body => ({
  params: { number: '۱۰۱' }, body, roleCatalog: catalog,
  actorRoles: catalog.filter(r => r.code === 'admin'),
});
const response = () => ({
  code: 200,
  status(code) { this.code = code; return this; },
  json(body) { this.body = body; },
});

test('contract editor rejects account, ownership, number and financial changes', async () => {
  for (const body of [{ role: 'admin' }, { name: 'Test' }, { user: 'other' },
    { contractNumber: 102 }, { calculatedChargeDebt: 0 }, { area: true }]) {
    const res = response();
    await updateContract(req(body), res);
    assert.equal(res.code, 400);
  }
});

test('contract updates are scoped to the owner permissions and normalize Jalali dates', async t => {
  const owner = new User({ role: 'contractor' });
  const contract = new Contract({ user: owner._id, contractNumber: 101, area: 10 });
  t.mock.method(Contract, 'findOne', async query => {
    assert.equal(query.contractNumber, 101);
    return contract;
  });
  t.mock.method(User, 'findById', async () => owner);
  const save = t.mock.method(contract, 'save', async () => contract.validate());
  const res = response();
  const authorized = body => {
    const request = req(body);
    request.actorRoles = request.actorRoles.map(role => ({
      ...role, permissions: [...role.permissions, permissions.readCompanyAccounts],
    }));
    return request;
  };
  await updateContract(authorized({ contractStartDate: '۱۴۰۴-۰۱-۰۲' }), res);
  assert.equal(res.code, 200);
  assert.equal(contract.contractStartDate, '1404-01-02');
  owner.role = 'employee';
  await updateContract(authorized({ area: 123 }), res);
  assert.equal(res.code, 403);
  assert.equal(save.mock.callCount(), 1);
});

test('number availability covers current and embedded contracts without exposing owner data', async t => {
  t.mock.method(Contract, 'exists', async ({ contractNumber }) => contractNumber === 101 ? { _id: 1 } : null);
  t.mock.method(User.collection, 'findOne', async ({ contractNumber }) => contractNumber === 102 ? { _id: 2 } : null);
  for (const [number, available] of [['۱۰۱', false], ['00102', false], ['١٠٣', true]]) {
    const res = response();
    await checkContractNumber({ params: { number } }, res);
    assert.deepEqual(res.body, { available });
  }
  for (const number of ['0', '12.3', '1e2', '12a', '9007199254740992']) {
    const res = response();
    await checkContractNumber({ params: { number } }, res);
    assert.equal(res.code, 400);
  }
});

test('contract filters reject invalid choices and area ranges before querying', async t => {
  const aggregate = t.mock.method(Contract, 'aggregate', async () => [{ items: [], count: [] }]);
  for (const query of [
    { naturalOrLegal: 'company' }, { isActive: 'yes' }, { contractCount: 'many' },
    { minArea: '12.345' }, { maxArea: '-1' }, { minArea: '۲۰', maxArea: '10' },
  ]) {
    const res = response();
    await listContracts({ query }, res);
    assert.equal(res.code, 400);
  }
  assert.equal(aggregate.mock.callCount(), 0);
});
