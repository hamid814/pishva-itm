import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { available, billChanges, planAllocation, returnRows, subtractRows } from '../src/utils/paymentAllocation.js';
import Payment from '../src/models/Payment.js';
import Bill from '../src/models/Bill.js';
import { allocatePayment } from '../src/controllers/allocationController.js';

const id = () => new mongoose.Types.ObjectId();
const contractor = id();
const makeBill = number => ({
  _id: id(), number, contractor, __v: 0, total: 100, paid: 10, status: 'partial',
  lines: [{ _id: id(), serviceTitle: 'water', total: 80, paid: 10 },
    { _id: id(), serviceTitle: 'fee', total: 20, paid: 0 }],
});

test('a returned cheque uses credit first, then newest allocations, including repeated lines', () => {
  const allocations = [{ line: 'a', amount: 40 }, { line: 'b', amount: 25 }, { line: 'a', amount: 15 }];
  const payment = { amount: 100, allocations };
  assert.deepEqual(returnRows(payment, { amount: 10 }), []);
  const rows = returnRows(payment, { amount: 50 });
  assert.deepEqual(rows, [{ line: 'a', amount: 15 }, { line: 'b', amount: 15 }]);
  const remaining = subtractRows(allocations, rows);
  assert.deepEqual(remaining, [{ line: 'a', amount: 40 }, { line: 'b', amount: 10 }]);
  assert.equal(available({ amount: 100, allocations: remaining, cheques: [{ amount: 50, status: 'returned' }] }), 0);
});

test('FIFO respects prior payments, contractor boundaries and the net bill cap', () => {
  const first = makeBill('1'), second = makeBill('2');
  const payment = { contractor, amount: 140, allocations: [{ amount: 10 }] };
  const plan = planAllocation(payment, [{ ...first, contractor: id() }, first, second], 'fifo');
  assert.deepEqual(plan.rows.map(r => r.amount), [70, 20, 40]);
  assert.equal(plan.remaining, 0);
  assert.equal(billChanges(first, plan.rows.slice(0, 2), false, id()).$set.status, 'paid');
  second.total = 30;
  assert.equal(planAllocation(payment, [first, second], 'fifo').remaining, 20);
  assert.equal(available(payment), 130);
});

test('manual allocation rejects repeated, foreign and overdrawn lines and supports reversal', () => {
  const bill = makeBill('1');
  const payment = { contractor, amount: 25 };
  const row = { line: String(bill.lines[0]._id), amount: '۱۰' };
  const plan = input => planAllocation(payment, [bill], 'manual', input);
  for (const bad of [[row, row], [{ ...row, line: String(id()) }], [{ ...row, amount: 26 }], []]) {
    assert.throws(() => plan(bad), RangeError);
  }
  const { rows, remaining } = plan([row]);
  assert.equal(remaining, 15);
  const changes = billChanges(bill, [...rows, ...rows], false, id()).$set;
  assert.equal(changes['lines.0.paid'], 30);
  const reversed = billChanges(bill, rows, true, id()).$set;
  assert.equal(reversed.status, 'issued');
  assert.equal(reversed.paid, 0);
  assert.throws(() => billChanges(bill, [...rows, ...rows], true, id()), RangeError);
});

test('manual preview, payment reservation and versioned bill update use the same amounts', async t => {
  const bill = makeBill('1');
  const payment = { _id: id(), bill: bill._id, contractor, amount: 50, status: 'approved', allocations: [], __v: 0 };
  const query = value => ({ sort() { return this; }, select() { return this; }, lean: async () => value });
  t.mock.method(Payment, 'findOne', () => query(payment));
  t.mock.method(Bill, 'find', () => query([bill]));
  t.mock.method(Bill, 'findOne', () => query(bill));
  const lock = t.mock.method(Payment, 'findOneAndUpdate', (filter, update) => {
    assert.equal(filter.operation, null);
    assert.equal(filter.__v, 0);
    return query({ ...payment, operation: update.$set.operation });
  });
  const update = t.mock.method(Bill, 'updateOne', async () => ({ matchedCount: 1 }));
  t.mock.method(Payment, 'updateOne', async () => ({ matchedCount: 1 }));
  const req = { bill, user: { _id: id() }, params: { paymentId: String(payment._id) },
    body: { action: 'preview', mode: 'manual', rows: [{ line: String(bill.lines[1]._id), amount: 15 }] } };
  const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
  await allocatePayment(req, res);
  assert.equal(res.body.remaining, 35);
  const token = res.body.token;
  req.body.action = 'apply';
  await allocatePayment(req, res);
  assert.equal(res.code, 409);
  assert.equal(lock.mock.calls.length, 0);
  req.body.token = token;
  await allocatePayment(req, res);
  assert.equal(res.body.partial, false);
  assert.equal(update.mock.calls[0].arguments[1].$set['lines.1.paid'], 15);
  assert.equal(update.mock.calls[0].arguments[1].$set.paid, 25);
});

test('an interrupted reversal still requires an active superuser to resume', async t => {
  const payment = { operation: { mode: 'reverse' } };
  t.mock.method(Payment, 'findOne', () => ({ lean: async () => payment }));
  const res = { status(code) { this.code = code; return this; }, json() {} };
  await allocatePayment({ bill: makeBill('1'), params: { paymentId: String(id()) }, body: { action: 'resume' },
    actorRoles: [{ code: 'accountant', isActive: true }, { code: 'superuser', isActive: false }] }, res);
  assert.equal(res.code, 403);
});

test('approval is required and resuming a committed bill does not pay it twice', async t => {
  const bill = makeBill('1');
  const payment = { _id: id(), bill: bill._id, contractor, status: 'approved', amount: 200, allocations: [], __v: 0 };
  const rows = planAllocation(payment, [bill], 'fifo').rows;
  payment.operation = { _id: id(), rows, mode: 'fifo', reverse: false, by: id(), at: new Date() };
  const doc = new Payment(payment);
  await doc.validate(['operation']);
  t.mock.method(Payment, 'findOne', filter => {
    assert.equal(filter.status, 'approved');
    return { lean: async () => payment };
  });
  t.mock.method(Bill, 'findOne', () => ({ lean: async () => null }));
  t.mock.method(Bill, 'exists', async filter => {
    assert.equal(filter.paymentOperations, payment.operation._id);
    return { _id: bill._id };
  });
  const save = t.mock.method(Payment, 'updateOne', async () => ({ matchedCount: 1 }));
  const res = { json(body) { this.body = body; } };
  await allocatePayment({ bill, params: { paymentId: String(payment._id) }, body: { action: 'resume' } }, res);
  assert.equal(res.body.remaining, 110);
  assert.equal(res.body.partial, false);
  assert.equal(save.mock.calls[0].arguments[1].$set.allocations.length, 2);
});
