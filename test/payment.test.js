import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import Bill from '../src/models/Bill.js';
import Contract from '../src/models/Contract.js';
import Payment from '../src/models/Payment.js';
import BankAccount from '../src/models/BankAccount.js';
import SystemSettings from '../src/models/SystemSettings.js';
import { createPayment, reviewPayment, listPayments, paymentOptions } from '../src/controllers/paymentController.js';
import { myReceipts } from '../src/controllers/receiptController.js';
import { listCheques, resolveCheque } from '../src/controllers/chequeController.js';
import User from '../src/models/User.js';
import { tehranToday } from '../src/utils/subscriptionFields.js';

const id = () => new mongoose.Types.ObjectId();
const response = () => ({ status(code) { this.code = code; return this; }, json(body) { this.body = body; } });
const accountant = [{ code: 'accountant', isActive: true, permissions: ['companyAccounts.read'] }];

test('without company account access, histories omit account choices and writes are denied', async t => {
  t.mock.method(BankAccount, 'find', () => assert.fail('must not fetch account list'));
  t.mock.method(SystemSettings, 'preferencesForUse', async () => ({ chequeDays: 2 }));
  for (const model of [Bill, Payment]) t.mock.method(model, 'find', () => ({
    sort() { return this; }, select() { return this; }, populate() { return this; }, lean: () => [],
  }));
  const req = request();
  req.actorRoles = [{ code: 'admin', isActive: true, permissions: ['bills.read'] }];
  const res = response();
  res.set = () => res;
  for (const load of [paymentOptions, listCheques, myReceipts]) {
    if (load === myReceipts) req.actorRoles = [{ code: 'contractor', isActive: true, permissions: [] }];
    res.body = null;
    await load(req, res);
    assert.deepEqual(res.body.accounts, []);
    assert.equal(res.body.canSelectAccount, false);
    await createPayment(req, res);
    assert.equal(res.code, 403);
  }
  const denied = response();
  await resolveCheque({ actorRoles: [], params: {}, body: { action: 'clear' } }, denied);
  assert.equal(denied.code, 403);
});
test('payment search matches a Persian contract number through bill lines', async t => {
  const contract = id(), bill = id();
  t.mock.method(Contract, 'findOne', filter => {
    assert.deepEqual(filter, { contractNumber: 123 });
    return { select: () => ({ lean: () => ({ _id: contract }) }) };
  });
  t.mock.method(User, 'find', () => ({ distinct: () => [] }));
  t.mock.method(Bill, 'find', filter => {
    assert.deepEqual(filter.$or[1], { 'lines.contracts': contract });
    return { distinct: () => [bill] };
  });
  t.mock.method(Payment, 'countDocuments', filter => {
    assert.deepEqual(filter.$or[2], { bill: { $in: [bill] } });
    return 0;
  });
  t.mock.method(Payment.Query.prototype, 'exec', async () => []);
  const res = response();
  res.set = () => res;
  await listPayments({ actorRoles: accountant, query: { q: '۱۲۳' } }, res);
  assert.equal(res.body.total, 0);
});
test('payment list restricts roles, validates filters and searches literal tracking numbers', async t => {
  const res = response();
  res.set = () => res;
  await listPayments({ actorRoles: [{ code: 'contractor', isActive: true }] }, res);
  assert.equal(res.code, 403);
  for (const query of [{ method: 'cash' }, { page: '0' }, { status: { $ne: null } }]) {
    res.code = undefined;
    await listPayments({ actorRoles: accountant, query }, res);
    assert.equal(res.code, 400);
  }
  for (const model of [User, Bill]) t.mock.method(model, 'find', () => ({ distinct: () => [] }));
  t.mock.method(Payment, 'countDocuments', () => 21);
  t.mock.method(Payment, 'find', filter => {
    assert.equal(filter.status, 'approved');
    assert.equal(filter.method, 'pos');
    assert.ok(filter.$or[0].tracking.test('1.۲'));
    assert.ok(!filter.$or[0].tracking.test('132'));
    return {
      select(fields) { assert.ok(!fields.includes('receiptPhoto')); return this; },
      sort() { return this; }, skip(n) { assert.equal(n, 20); return this; },
      limit(n) { assert.equal(n, 20); return this; }, populate() { return this; }, lean: () => [],
    };
  });
  await listPayments({ actorRoles: accountant, query: { status: 'approved', method: 'pos', page: '2', q: '۱.2' } }, res);
  assert.equal(res.body.pages, 2);
});
function request() {
  return { actorRoles: accountant, user: { _id: id() }, bill: { _id: id(), contractor: id(), status: 'issued', total: 100, paid: 0 },
    body: { requestId: 'a'.repeat(36), account: String(id()), method: 'transfer', tracking: '-', amount: '۱۰۰',
      receivedOn: tehranToday(), status: 'approved', requiresManager: false, contractor: id() } };
}

test('payments validate tracking, method, positive amount and totals of multiple cheques', async () => {
  const valid = { requestId: 'a'.repeat(36), bill: id(), contractor: id(), createdBy: id(), account: id(),
    destination: { bank: 'A', title: 'B', accountNumber: '010' }, method: 'cheque', amount: 100, tracking: '-',
    receivedOn: tehranToday(), status: 'pending', requiresManager: true,
    cheques: [{ number: '1', amount: 60, dueOn: '1405-10-01' }, { number: '2', amount: 40, dueOn: '1405-11-01' }] };
  await new Payment(valid).validate();
  for (const change of [{ tracking: ' ' }, { method: 'cash', cheques: [] }, { amount: 0 }, { amount: 99 },
    { cheques: [] }, { method: 'pos' }, { method: 'gateway', amount: 0.1, cheques: [] }]) {
    await assert.rejects(new Payment({ ...valid, ...change }).validate());
  }
});

test('server fixes contractor and approval, preserves bank snapshot and warns on excess', async t => {
  const req = request();
  t.mock.method(Bill, 'updateOne', async () => ({ matchedCount: 1 }));
  const account = { _id: req.body.account, title: 'A', bank: 'B', accountNumber: '010' };
  t.mock.method(BankAccount, 'findOne', filter => {
    assert.equal(filter.isActive, true);
    return { lean: async () => account };
  });
  t.mock.method(SystemSettings, 'preferencesForUse', async () => ({ managerApproval: true }));
  t.mock.method(Payment, 'exists', async () => false);
  t.mock.method(Payment, 'find', () => ({ select() { return this; }, lean: async () => [{ amount: 1 }] }));
  const create = t.mock.method(Payment, 'create', async data => {
    const doc = new Payment(data);
    await doc.validate();
    return doc;
  });
  const res = response();
  await createPayment(req, res);
  assert.equal(res.code, 409);
  assert.equal(res.body.excess, true);
  assert.equal(create.mock.calls.length, 0);
  req.body.confirmExcess = true;
  await createPayment(req, res);
  assert.equal(res.code, 201);
  const saved = create.mock.calls[0].arguments[0];
  assert.equal(saved.contractor, req.bill.contractor);
  assert.equal(saved.requiresManager, true);
  assert.equal(saved.status, 'pending');
  assert.equal(saved.destination.accountNumber, '010');
  assert.equal(saved.amount, 100);
});

test('only managers approve and only superusers can cancel with a reason', async t => {
  const req = request();
  req.params = { paymentId: String(id()) };
  req.body = { action: 'approve' };
  const res = response();
  const update = t.mock.method(Payment, 'updateOne', async () => ({ matchedCount: 1 }));
  await reviewPayment(req, res);
  assert.equal(res.code, 403);
  req.actorRoles = [{ code: 'admin', isActive: true }];
  await reviewPayment(req, res);
  assert.equal(update.mock.calls[0].arguments[0].status, 'pending');
  req.body.action = 'cancel';
  await reviewPayment(req, res);
  assert.equal(res.code, 403);
  req.actorRoles = [{ code: 'superuser', isActive: true }];
  await reviewPayment(req, res);
  assert.equal(res.code, 400);
  req.body.reason = 'اشتباه';
  await reviewPayment(req, res);
  assert.equal(update.mock.calls[1].arguments[1].$set.status, 'cancelled');
});
