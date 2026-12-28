import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import Contract from '../src/models/Contract.js';
import User from '../src/models/User.js';
import Bill from '../src/models/Bill.js';
import Payment from '../src/models/Payment.js';
import WaterSubscription from '../src/models/WaterSubscription.js';
import { transferContract, updateContract } from '../src/controllers/contractController.js';
import { myContractorFile } from '../src/controllers/contractorFile.js';
import { ownBill } from '../src/controllers/receiptController.js';
import { calculateBill } from '../src/controllers/waterBillController.js';
import { defaultRoles } from '../src/rbac.js';

const id = () => new mongoose.Types.ObjectId();
const data = { contractNumber: 101, user: id(), area: 10 };
const response = () => ({
  code: 200, status(n) { this.code = n; return this; },
  sendStatus(n) { this.code = n; }, set() { return this; }, json(value) { this.body = value; },
});

test('no inferred start, inclusive termination and half-open ownership at transfer', async () => {
  const c = new Contract(data);
  const actor = id(), next = id();
  await c.validate();
  assert.equal(c.ownerOn('1403-01-01'), null);
  assert.equal(c.transferTo(next, '1403-01-01', actor), false);
  c.$locals.actor = actor;
  c.contractStartDate = '۱۴۰۳-۰۱-۰۱';
  c.contractEndDate = '1403-07-01';
  await c.validate();
  await c.validate();
  assert.equal(c.ownershipHistory.length, 1);
  assert.ok(c.ownershipHistory[0].registeredBy.equals(actor));
  assert.equal(c.transferTo(data.user, '1403-02-01', actor), false);
  assert.equal(c.transferTo(next, '1403-01-01', actor), false);
  assert.equal(c.transferTo(next, '1403-07-02', actor), false);
  assert.ok(c.transferTo(next, '1403-07-01', actor));
  await c.validate();
  assert.ok(c.ownerOn('1403-06-31').equals(data.user));
  assert.ok(c.ownerOn('1403-07-01').equals(next));
  assert.equal(c.ownerOn('1403-07-02'), null);
  c.ownershipHistory[0].endDate = '1403-06-31';
  await assert.rejects(c.validate(), /ownershipHistory/);
});

test('reject reversed dates, unauthorized transfers and generic history writes', async () => {
  await assert.rejects(new Contract({ ...data, contractStartDate: '1403-01-02',
    contractEndDate: '1403-01-01' }).validate(), /contractEndDate/);
  const res = response();
  await transferContract({ actorRoles: [] }, res);
  assert.equal(res.code, 403);
  await updateContract({ params: { number: 101 }, body: { ownershipHistory: [] } }, res);
  assert.equal(res.code, 400);
});

test('concurrent transfers preserve previous bills and payments and quarantine shared water', {
  skip: process.env.WATER_API_TEST !== '1',
}, async t => {
  const db = 'ownership_test_' + randomUUID().replaceAll('-', '');
  await mongoose.connect('mongodb://127.0.0.1:' + (process.env.WATER_TEST_PORT || 27017) + '/' + db);
  t.after(async () => {
    try { if (mongoose.connection.name === db) await mongoose.connection.dropDatabase(); }
    finally { await mongoose.disconnect(); }
  });
  const next = id(), bill = id(), meter = id(), actor = id();
  await User.collection.insertMany([data.user, next].map((_id, i) => ({
    _id, role: 'contractor', phoneNumber: '0912000000' + i, nationalId: String(i),
  })));
  const c = await Contract.create({ ...data, contractStartDate: '1403-01-01' });
  const other = await Contract.create({ ...data, contractNumber: 102, contractStartDate: '1403-01-01' });
  await WaterSubscription.collection.insertOne({ _id: meter, contracts: [c._id, other._id] });
  await Bill.collection.insertOne({ _id: bill, number: '1', contractor: data.user,
    status: 'partial', total: 100, paid: 20, lines: [{ contracts: [c._id] }] });
  await Payment.collection.insertOne({ contractor: data.user, bill, amount: 20 });
  const roleCatalog = defaultRoles.map(r => ({ ...r, _id: id(), isActive: true }));
  const req = { user: { _id: actor }, params: { number: 101 }, roleCatalog,
    actorRoles: roleCatalog.filter(r => r.code === 'superuser'),
    body: { transferDate: '۱۴۰۳-۰۷-۰۱', updatedAt: c.updatedAt.toISOString(), newOwnerId: String(next) } };
  const results = [response(), response()];
  await Promise.all(results.map(res => transferContract(req, res)));
  assert.deepEqual(results.map(r => r.code).sort(), [200, 409]);
  const saved = await Contract.findById(c._id);
  assert.ok(saved.user.equals(next));
  assert.equal(saved.__v, 1);
  assert.ok(saved.ownershipHistory[1].registeredBy.equals(actor));
  assert.equal(saved.waterReviewRequired, true);
  assert.equal((await calculateBill(String(meter), actor, {
    dueOn: '1410-01-01', fromReading: String(id()), toReading: String(id()),
  })).status, 409);
  const res = response();
  await updateContract({ ...req, body: { area: 15 } }, res);
  assert.equal(res.code, 409);
  for (const _id of [data.user, next]) {
    const request = { user: { _id }, params: { id: String(bill) } };
    const file = response();
    await myContractorFile(request, file);
    assert.equal(file.body.subscriptions.length, 0);
    assert.equal(file.body.bills.length, _id === next ? 0 : 1);
    assert.equal(file.body.payments.length, _id === next ? 0 : 1);
    await ownBill(request, file, () => {});
    assert.equal(file.code, _id === next ? 404 : 200);
  }
  const transfer = response();
  await transferContract({ ...req, params: { number: 102 },
    body: { ...req.body, updatedAt: other.updatedAt.toISOString() } }, transfer);
  assert.equal(transfer.code, 200);
  const former = response();
  await myContractorFile({ user: { _id: data.user } }, former);
  assert.equal(former.body.contracts.length, 0);
  assert.equal(former.body.bills.length, 1);
  assert.equal(former.body.payments.length, 1);
  assert.equal((await calculateBill(String(meter), actor, {
    dueOn: '1410-01-01', fromReading: String(id()), toReading: String(id()),
  })).status, 409);
});
