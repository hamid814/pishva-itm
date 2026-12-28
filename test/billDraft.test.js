import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import Bill from '../src/models/Bill.js';
import Contract from '../src/models/Contract.js';
import ChargeTariff from '../src/models/ChargeTariff.js';
import Service from '../src/models/Service.js';
import { seedServices } from '../src/seedServices.js';
import { chargeCost } from '../src/utils/chargeCost.js';
import { migrateBillNumberIndex } from '../src/migrateBillNumberIndex.js';
import { changeDraft } from '../src/controllers/billController.js';
import { ownBill } from '../src/controllers/receiptController.js';
import { draftFromBill } from '../src/services/moadian/drafts.js';

const id = () => new mongoose.Types.ObjectId();
const user = { _id: id() };
const response = () => ({
  code: 200, status(n) { this.code = n; return this; }, json(value) { this.value = value; },
});

test('draft lifecycle, historical charge snapshots and safe number migration', {
  skip: process.env.WATER_API_TEST !== '1',
}, async t => {
  const db = 'draft_test_' + randomUUID().replaceAll('-', '');
  await mongoose.connect('mongodb://127.0.0.1:' + (process.env.WATER_TEST_PORT || 27017) + '/' + db);
  t.after(async () => {
    try { if (mongoose.connection.name === db) await mongoose.connection.dropDatabase(); }
    finally { await mongoose.disconnect(); }
  });
  const old = mongoose.connection.collection('legacy_bills');
  await old.createIndex({ number: 1 }, { unique: true });
  await old.insertOne({ status: 'issued', number: 'OLD' });
  assert.equal((await migrateBillNumberIndex(old)).applied, false);
  assert.ok((await old.indexes()).some(i => i.name === 'number_1'));
  await old.insertOne({ status: 'draft', number: 'OLD-DRAFT' });
  await assert.rejects(migrateBillNumberIndex(old, true), /بررسی/);
  await old.deleteOne({ number: 'OLD-DRAFT' });
  await migrateBillNumberIndex(old, true);
  await migrateBillNumberIndex(old, true);
  await old.insertMany([{ status: 'draft' }, { status: 'draft' }]);
  await assert.rejects(old.insertOne({ number: 'OLD' }), { code: 11000 });

  await Bill.init();
  await seedServices();
  const contractor = id();
  const contract = await Contract.create({ user: contractor, area: 2000, contractNumber: 1,
    contractStartDate: '1402-01-01' });
  assert.ok(contract.transferTo(id(), '1402-07-01', user._id));
  await contract.save();
  const tariff = await ChargeTariff.create({ title: 'نمونه', fixedAmount: 12000000,
    ratePerSquareMeter: 10000, effectiveFrom: '1402-01-01', effectiveTo: '1402-12-29', createdBy: user._id });
  const services = await Service.find({ isActive: true }).lean();
  const [preview] = chargeCost({ contract, services, tariffs: [tariff],
    periodStart: '1402-01-01', periodEnd: '1402-01-31' }).candidates;
  const input = { createdBy: user._id, contractor, lines: preview.lines, batch: id() };
  await assert.rejects(Bill.create({ ...input, number: 'manual' }));
  await assert.rejects(Bill.create({ ...input, issuedOn: '1402-01-01' }));
  await assert.rejects(Bill.create({ ...input, createdBy: undefined }));
  await assert.rejects(Bill.create({ ...input, contractor: contract.user }));
  await assert.rejects(Bill.create({ ...input, lines: preview.lines.slice(0, 1) }));
  await assert.rejects(Bill.create({ ...input, lines: preview.lines.map(l => ({ ...l, discount: l.amount })) }));
  const [a, b] = await Promise.all([Bill.create(input), Bill.create(input)]);
  assert.equal(a.number, undefined);
  assert.equal(a.issuedBy, undefined);
  assert.equal(a.issuedOn, undefined);
  assert.equal(a.outstanding(), 0);
  assert.equal(a.isOverdue('1405-01-01'), false);
  assert.equal(a.lines[1].amount, 1666667);
  assert.equal(a.lines[1].rate, 10000 / 12);
  assert.equal(a.lines[1].charge.effectiveUnitRate.numerator, '2500');
  assert.throws(() => draftFromBill(a, []));
  const denied = response();
  await ownBill({ user: { _id: contractor }, params: { id: a.id } }, denied, () => assert.fail());
  assert.equal(denied.code, 404);
  await assert.rejects(Bill.updateOne({ _id: a._id }, { $set: { status: 'issued' } }));
  a.status = 'issued';
  await assert.rejects(a.save());
  const change = async (bill, method, body) => {
    const res = response();
    await changeDraft({ actorRoles: [{ isActive: true, permissions: ['charge.billing.create'] }], params: { id: bill.id }, user, method, body }, res);
    return res;
  };
  const patch = { __v: 0, dueOn: '1410-01-01', discounts: [{ line: a.lines[0].id, discount: 500000 }] };
  const edited = await change(a, 'PATCH', patch);
  assert.equal(edited.code, 200);
  assert.equal(edited.value.bill.total, 2166667);
  assert.equal((await change(a, 'PATCH', patch)).code, 409);
  assert.equal((await change(b, 'DELETE', { __v: 0 })).code, 200);
  assert.equal(await Bill.findById(b._id), null);
  assert.ok((await Bill.collection.findOne({ _id: b._id })).discarded.by.equals(user._id));
  const issue = { version: 1, issuedOn: '1405-01-01', issuedBy: user._id };
  await assert.rejects(Bill.issueDraft(a.id, { ...issue, version: 0 }));
  await assert.rejects(Bill.issueDraft(a.id, { ...issue, issuedOn: '1411-01-01' }));
  const attempts = await Promise.allSettled([Bill.issueDraft(a.id, issue), Bill.issueDraft(a.id, issue)]);
  assert.ok(attempts.some(r => r.status === 'fulfilled'), attempts[0].reason?.stack);
  const issued = await Bill.issueDraft(a.id, issue);
  assert.equal(issued.number, '1405-00001');
  assert.equal(issued.outstanding(), 2166667);
  assert.equal((await mongoose.model('BillCounter').findById('1405')).sequence, 1);
  const duplicate = await Bill.create({ ...input, dueOn: '1410-01-01' });
  await assert.rejects(Bill.issueDraft(duplicate.id, { ...issue, version: 0 }), { code: 11000 });
  const [second] = chargeCost({ contract, services, tariffs: [tariff],
    periodStart: '1402-02-01', periodEnd: '1402-02-31' }).candidates;
  const interrupted = await Bill.create({ ...input, lines: second.lines, dueOn: '1410-01-01' });
  const write = Bill.collection.updateOne.bind(Bill.collection);
  const failure = t.mock.method(Bill.collection, 'updateOne', async (filter, update, ...args) => {
    if (update.$set?.number) throw new Error('simulated interruption');
    return write(filter, update, ...args);
  });
  const retry = { ...issue, version: 0 };
  await assert.rejects(Bill.issueDraft(interrupted.id, retry), /simulated interruption/);
  failure.mock.restore();
  await Bill.collection.updateOne({ _id: interrupted._id }, { $set: { 'issueClaim.at': new Date(0) } });
  await Bill.recoverChargeClaims([contract._id]);
  const recovered = await Bill.collection.findOne({ _id: interrupted._id });
  assert.equal(recovered.issueClaim, undefined);
  assert.equal(recovered.chargeDays, undefined);
  assert.equal((await Bill.issueDraft(interrupted.id, retry)).number, '1405-00002');
  assert.equal((await mongoose.model('BillCounter').findById('1405')).sequence, 2);
  assert.equal((await change(issued, 'DELETE', { __v: issued.__v })).code, 409);
  issued.lines[0].paid = 100;
  await issued.save();
  assert.equal(issued.status, 'partial');
  issued.dueOn = '1410-01-02';
  await assert.rejects(issued.save());
  const changed = await Bill.findById(a._id);
  changed.lines[1].rate = 833;
  await assert.rejects(changed.save());
  const stale = await Bill.create({ ...input, dueOn: '1410-01-01' });
  tariff.ratePerSquareMeter++;
  await tariff.save();
  await assert.rejects(Bill.issueDraft(stale.id, { ...issue, version: 0 }), /بازبینی/);
  assert.equal((await Bill.findById(stale.id)).number, undefined);
});
