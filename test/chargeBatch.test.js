import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import express from 'express';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import routes from '../src/routes/index.js';
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';
import Contract from '../src/models/Contract.js';
import { TaxInvoice } from '../src/models/TaxDocuments.js';
import Payment from '../src/models/Payment.js';
import Bill from '../src/models/Bill.js';
import ChargeTariff from '../src/models/ChargeTariff.js';
import SystemSettings from '../src/models/SystemSettings.js';
import { defaultRoles } from '../src/rbac.js';
import { seedServices } from '../src/seedServices.js';

test('charge HTTP workflow, overlap, stale data and partial retry', {
  skip: process.env.WATER_API_TEST !== '1',
}, async t => {
  const db = 'charge_batch_test_' + randomUUID().replaceAll('-', '');
  await mongoose.connect('mongodb://127.0.0.1:' + (process.env.WATER_TEST_PORT || 27017) + '/' + db);
  t.after(async () => {
    try { if (mongoose.connection.name === db) await mongoose.connection.dropDatabase(); }
    finally { await mongoose.disconnect(); }
  });
  const app = express();
  app.use(express.json(), cookieParser());
  app.use('/api', routes);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  process.env.JWT_SECRET = randomUUID();
  const roles = await Role.insertMany(defaultRoles);
  const users = {};
  for (const code of ['superuser', 'admin', 'contractor']) {
    users[code] = (await User.collection.insertOne({ role: code, roles: [roles.find(r => r.code === code)._id],
      isActive: true, isFirstLogin: false, phoneNumber: code, nationalId: code })).insertedId;
  }
  async function request(path, body, expected = 200, method = 'POST', role = 'superuser') {
    const token = jwt.sign({ id: users[role] }, process.env.JWT_SECRET);
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api' + path, {
      method, headers: { Cookie: 'token=' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const text = await response.text();
    assert.ok([expected].flat().includes(response.status), path + ' ' + response.status + ' ' + text.slice(0, 600));
    return JSON.parse(text);
  }
  await seedServices();
  const owner = users.previous = new mongoose.Types.ObjectId();
  await User.collection.insertOne({ _id: owner, name: 'مالک نمونه', role: 'contractor', isActive:true, isFirstLogin:false, roles:[roles.find(r=>r.code==='contractor')._id],
    phoneNumber: '09120000000', nationalId: '0123456789' });
  const rows = await Contract.insertMany(Array.from({ length: 200 }, (_, i) => ({
    contractNumber: i + 1, user: owner, area: 2000, contractStartDate: '1402-01-01',
  })));
  await ChargeTariff.create({ title: 'سالانه', effectiveFrom: '1402-01-01', effectiveTo: '1402-12-29',
    fixedAmount: 12000000, ratePerSquareMeter: 60000, createdBy: users.superuser });
  const input = { contractIds: [rows[0].id, rows[0].id], periodStart: '1402-01-01', periodEnd: '1402-03-31',
    dueOn: '1410-01-01' };
  const preview = body => request('/charge/preview', body);
  const save = async body => {
    const data = await preview(body);
    const payload = { ...body, requestId: randomUUID(), fingerprint: data.fingerprint, confirmWarnings: true };
    const { batch } = await request('/charge/batches', payload, 201);
    assert.equal((await request('/charge/batches', payload)).batch._id, batch._id);
    return batch;
  };
  const details = batch => request('/bill-batches/' + batch._id, undefined, 200, 'GET');
  const single = (bill, status, key = randomUUID()) => request('/bills/' + bill._id + '/issue',
    { __v: bill.__v, confirm: true, requestId: key }, status);
  await request('/charge/preview', input, 403, 'POST', 'admin');
  await request('/charge/preview', { ...input, dueOn: null }, 400);
  const data = await preview(input);
  const options = await request('/charge/options', undefined, 200, 'GET');
  assert.equal(options.calculationMethod, 'monthly');
  const pageTwo = await request('/charge/contracts?page=2', undefined, 200, 'GET');
  assert.equal(pageTwo.pagination.page, 2);
  assert.equal(pageTwo.contracts[0].owner, 'مالک نمونه');
  assert.equal(data.ownerNames[String(owner)], 'مالک نمونه');
  const history = await request('/contracts/1/ownership', undefined, 200, 'GET');
  assert.equal(history.ownershipHistory[0].owner.name, 'مالک نمونه');
  assert.equal(data.total, 33000000);
  assert.equal(data.count, 1);
  assert.equal(await Bill.countDocuments(), 0);
  await request('/charge/batches', { ...input, fingerprint: 'old', requestId: randomUUID() }, 409);
  const first = await save(input);
  const second = await save(input);
  const a = (await details(first)).bills[0], b = (await details(second)).bills[0];
  assert.equal(a.number, undefined);
  await request('/bills/' + a._id + '/issue', { __v: 0, requestId: randomUUID() }, 400);
  const keys = [randomUUID(), randomUUID()];
  const race = await Promise.all([single(a, [200, 409], keys[0]), single(b, [200, 409], keys[1])]);
  const winner = race.findIndex(r => r.results[0].number);
  assert.notEqual(winner, -1, JSON.stringify(race.map(r => r.results)));
  const issued = [a, b][winner];
  const replay = await single(issued, 200, keys[winner]);
  assert.equal(replay.results[0].number, race[winner].results[0].number);
  assert.equal(await Bill.countDocuments({ status: 'issued' }), 1);
  assert.equal((await preview(input)).count, 0);
  const report = (path, params='', status=200, role='superuser') =>
    request('/charge/reports/'+path+'?start=1402-01-01&end=1402-12-29'+params,undefined,status,'GET',role);
  await report('financial','',403,'contractor');
  await report('coverage','',403,'contractor');
  await report('financial','&batch=invalid',400);
  const covered = await report('coverage','&contract=1');
  assert.equal(covered.rows[0].covered,93);
  assert.equal(covered.rows[0].parts[1].start,'1402-04-01');
  const finance = await report('financial','&owner='+encodeURIComponent('مالک نمونه'));
  assert.equal(finance.summary.bills,1);
  assert.equal(finance.summary.net,33000000);
  assert.equal(finance.summary.balance,33000000);
  assert.equal((await report('financial','&kind=fixed')).summary.net,3000000);
  assert.equal((await report('financial','&basis=received')).summary.paid,0);
  const longer = { ...input, periodEnd: '1402-06-31' };
  const overlap = await preview(longer);
  assert.equal(overlap.requiresConfirmation, true);
  assert.equal(overlap.results[0].free[0].start, '1402-04-01');
  await request('/charge/batches', { ...longer, fingerprint: overlap.fingerprint, requestId: randomUUID() }, 409);
  await request('/bill-batches/' + issued.batch, { __v: replay.batch.__v }, 409, 'DELETE');
  const record = await TaxInvoice.collection.insertOne({ bill: new mongoose.Types.ObjectId(issued._id), sentViaSepidar:true });
  await request('/bills/' + issued._id + '/cancel', { reason: 'سند مالیاتی فعال' }, 409);
  assert.equal((await preview(input)).count, 0);
  await TaxInvoice.collection.deleteOne({ _id: record.insertedId });
  await request('/bills/' + issued._id + '/cancel', { reason: 'آزمون ابطال' });
  assert.equal((await preview(input)).count, 1);
  assert.equal((await report('financial')).summary.bills,0);
  await single([a, b][1 - winner], 200);
  const oneOwner = { ...input, contractIds: [rows[1].id] };
  const onePreview = await preview(oneOwner);
  const discounted = { ...oneOwner, requestId: randomUUID(), fingerprint: onePreview.fingerprint,
    discounts: [{ key: onePreview.results[0].candidates[0].key, amounts: [500000, 4500000] }] };
  const { batch: other } = await request('/charge/batches', discounted, 201);
  const draft = (await details(other)).bills[0];
  assert.equal(draft.total, 28000000);
  assert.equal(draft.contractNumber, 2);
  const patch = await request('/bills/' + draft._id + '/draft', { __v: draft.__v,
    discounts: [{ line: draft.lines[0]._id, discount: 100 }] }, 200, 'PATCH');
  await SystemSettings.updateOne({ _id: 'system' }, { $set: {
    chargeBilling: { calculationMethod: 'monthly', roundingUnit: 10 },
  } }, { upsert: true });
  const validate = '/bill-batches/' + other._id + '/validate';
  const stale = await request(validate, {});
  assert.ok(stale.results[0].error);
  await single(patch.bill, 409);
  const update = await request(validate, {});
  await request(validate, { refresh: true, confirm: true, fingerprint: update.fingerprint, __v: update.__v });
  const refreshed = await details(other);
  assert.equal(refreshed.batch.roundingUnit, 10);
  assert.equal(refreshed.bills[0].lines[0].discount, 100);
  assert.equal(refreshed.bills[0].lines[0].charge.roundingUnit, 10);
  await request('/bill-batches/' + other._id, { __v: refreshed.batch.__v }, 200, 'DELETE');
  assert.equal(await Bill.findById(draft._id), null);

  const incomplete = await Contract.create({ user: owner, contractNumber: 201, area: 2000 });
  const broken = await save({ ...input, contractIds: [incomplete.id] });
  assert.equal(broken.counts.errors, 1);
  assert.equal(broken.counts.drafts, 0);
  incomplete.contractStartDate = '1402-01-01';
  await incomplete.save();
  const verify = '/bill-batches/' + broken._id + '/validate';
  const retrySource = await request(verify, {});
  const fixed = await request(verify, { refresh: true, confirm: true, fingerprint: retrySource.fingerprint,
    __v: retrySource.__v });
  assert.equal(fixed.batch.counts.drafts, 1);
  assert.equal(fixed.batch.counts.errors, 0);
  const historical = (await details(broken)).bills[0];
  assert.ok(incomplete.transferTo(new mongoose.Types.ObjectId(), '1402-02-01', users.superuser));
  await incomplete.save();
  await single(historical, 409);
  assert.equal((await Bill.findById(historical._id)).number, undefined);
  const split = { ...input, contractIds: [incomplete.id] };
  const splitPreview = await preview(split);
  assert.equal(splitPreview.count, 2);
  const selectedKeys = [splitPreview.results[0].candidates[0].key];
  const selected = { ...split, selectedKeys, fingerprint: splitPreview.fingerprint, requestId: randomUUID() };
  const concurrent = await Promise.all([0, 1].map(() => request('/charge/batches', selected, [200, 201])));
  assert.equal(concurrent[0].batch._id, concurrent[1].batch._id);
  const saved = await details(concurrent[0].batch);
  assert.equal(saved.bills.length, 1);
  assert.equal(saved.bills[0].contractor, String(owner));
  await single(saved.bills[0], 200);
  assert.equal((await preview(split)).count, 1);

  const group = await save({ ...input, contractIds: rows.map(c => c.id), periodStart: '1402-07-01',
    periodEnd: '1402-07-30' });
  assert.equal(group.counts.drafts, 200);
  assert.equal((await details(group)).bills.length, 20);
  const drafts = await Bill.find({ batch: group._id }).select('_id __v').lean();
  const items = drafts.map((d, i) => ({ billId: d._id, __v: d.__v + (i < 5 ? 1 : 0) }));
  const issue = '/bill-batches/' + group._id + '/issue';
  const partial = await request(issue, { items, __v: group.__v, confirm: true, requestId: randomUUID() });
  assert.equal(partial.batch.status, 'partial');
  assert.equal(partial.batch.counts.issued, 195, JSON.stringify(partial.results.slice(-2)));
  assert.equal(partial.retry.length, 5);
  const done = await request(issue, { items: partial.retry.map(billId => ({ billId, __v: 0 })),
    __v: partial.batch.__v, confirm: true, requestId: randomUUID() });
  assert.equal(done.batch.counts.issued, 200);
  assert.equal(done.batch.status, 'completed');
  assert.equal((await request('/bill-batches?type=charge&status=completed', undefined, 200, 'GET'))
    .batches.some(b => b._id === group._id), true);

  const contract = await Contract.findById(rows[0]._id);
  const oldBill = await Bill.findOne({batch:group._id,'lines.sourceId':contract._id});
  await Payment.collection.insertOne({ bill:oldBill._id, contractor:owner, status:'approved',
    receivedOn:'1402-08-01', amount:5000, allocations:[{bill:oldBill._id,line:oldBill.lines[0]._id,amount:3000}] });
  await request('/contracts/1/transfer', { newOwnerId:users.contractor, transferDate:'1402-09-01',
    updatedAt:contract.updatedAt.toISOString() });
  const receipt = '/receipts/bills/'+oldBill.id;
  await request(receipt,undefined,404,'GET','contractor');
  const previous = await request(receipt,undefined,200,'GET','previous');
  assert.equal(previous.bill.number,oldBill.number);
  const historic = await report('financial','&contract=1&batch='+group._id);
  assert.ok(historic.rows.length && historic.rows.every(row=>row.former));
  assert.equal(historic.summary.paid,3000);
  assert.equal(historic.summary.balance,oldBill.total-3000);
  assert.equal((await report('financial','&basis=received&contract=1')).summary.paid,3000);
  await request('/bills/'+oldBill.id+'/cancel',{reason:'دارای پرداخت'},409);
});
