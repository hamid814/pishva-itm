import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import Bill from '../src/models/Bill.js';
import Payment from '../src/models/Payment.js';
import BankAccount from '../src/models/BankAccount.js';
import SystemSettings from '../src/models/SystemSettings.js';
import { createPayment, reviewPayment } from '../src/controllers/paymentController.js';
import { tehranToday } from '../src/utils/subscriptionFields.js';

const id = () => new mongoose.Types.ObjectId();
const response = () => ({ status(code) { this.code = code; return this; }, json(body) { this.body = body; } });
const accountant = [{ code: 'accountant', isActive: true }];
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
