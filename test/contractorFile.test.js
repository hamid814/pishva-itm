import test from 'node:test';
import assert from 'node:assert/strict';
import { report } from '../client/src/components/pages/users/fileReport.js';
import { available } from '../src/utils/paymentAllocation.js';

const line = { _id: 'l', serviceCode: 'water', contracts: ['a','b'], sourceId: 's',
  total: 100, paid: 30, quantity: 12, water: { start: '1404-01-01', end: '1404-02-01' } };
const bill = { _id: 'b1', number: '1', status: 'partial', issuedOn: '1404-02-02', dueOn: '1404-02-10', lines: [line] };
const data = { today: '1404-02-11', contracts: [{ _id: 'a', contractNumber: 1 }, { _id: 'b', contractNumber: 2 }],
  subscriptions: [{ _id: 's', contracts: ['a','b'] }],
  bills: [bill, { ...bill, status: 'cancelled' }, { ...bill, status: 'draft' }],
  payments: [{ bill: 'b1', amount: 40, unallocated: 10, status: 'approved', allocations: [{ line: 'l', amount: 30 }], receivedOn: '1404-02-03' }] };

test('whole account credits approved payments once, net of returned cheques', () => {
  const payment = { ...data.payments[0], allocations: [], cheques: [{ status: 'returned', amount: 15 }] };
  payment.unallocated = available(payment);
  const pending = { ...payment, status: 'pending', unallocated: 0 };
  const r = report({ ...data, payments: [...data.payments, payment, pending] });
  assert.deepEqual(r.ledger.map(row => row.slice(3)), [[0,100],[40,60],[25,35]]);
  assert.equal(r.debt, 70);
});

test('water and debt rows show meter serial or street and reading order', () => {
  const subscription = { ...data.subscriptions[0], street: { name: 'بهار' }, readingOrder: 3 };
  for (const [meterSerialNumber, expected] of [['M123', 'M123'], [null, 'بهار · 3']]) {
    const r = report({ ...data, subscriptions: [{ ...subscription, meterSerialNumber }] });
    assert.equal(r.water[0][2], expected);
    assert.equal(r.debtRows[0][2], expected);
  }
});

test('shared subscription counts once, only posted charges and allocations affect debt', () => {
  for (const id of ['', 'a', 'b']) {
    const r = report(data, id, 's');
    assert.deepEqual([r.total, r.paid, r.debt, r.overdue, r.volume], [100,30,70,70,12]);
    assert.equal(r.ledger.at(-1).at(-1), 70);
    assert.equal(r.debtRows.length, 1);
  }
  assert.equal(report(data, '', 'other').debt, 0);
});

test('settled estimate contributes money but volume comes from replacement only', () => {
  const r = report({ ...data, bills: [{ ...bill, settledBy: 'b2' }, { ...bill, _id: 'b2' }] });
  assert.equal(r.volume, 12);
  assert.equal(r.total, 200);
});

test('ledger keeps opening balance across the date filter, due today is current', () => {
  assert.equal(report({ ...data, today: bill.dueOn }).overdue, 0);
  const r = report(data, '', '', '1404-02-03');
  assert.equal(r.bills.length, 0);
  assert.equal(r.ledger[0].at(-1), 60);
  assert.equal(report({ ...data, payments: null, bills: null, subscriptions: null }).contracts.length, 2);
});
