import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeFinance, unbilledUsage } from '../src/controllers/financialReportController.js';
import { parseDate } from '../src/utils/subscriptionFields.js';

const bill = { number: '1', contractor: { _id: 'A', name: 'A' }, issuedOn: '1404-01-01',
  dueOn: '1404-01-10', status: 'partial', lines: [
    { serviceCode: 'charge', amount: 500, tax: 50, total: 550, paid: 550 },
    { serviceCode: 'water', amount: 100, tax: 10, total: 110, paid: 55 },
    { serviceCode: 'water-fee', amount: 200, tax: 20, total: 220, paid: 110 },
  ] };

test('water report excludes other services and cancellations, splits paid VAT and nets settlement', () => {
  const settlement = { ...bill, number: '2', settlementOf: 'base', lines: [
    { serviceCode: 'water', amount: 50, deduction: 100, tax: 5, deductedTax: 10, total: -55, paid: 0 },
  ] };
  const report = summarizeFinance([bill, settlement, { ...bill, status: 'cancelled' },
    { ...bill, status: 'draft' }, { ...bill, issuedOn: '1403-01-01' }], '1404-01-11', '1404-01-01');
  assert.equal(report.invoices.length, 3);
  assert.deepEqual(report.totals, { issued: 275, paid: 165, fees: 200, tax: 25, feesPaid: 100,
    taxPaid: 15, overdue: 165, debt: 110, credit: 0 });
  assert.equal(report.debtors[0].balance, 110);
  assert.equal(summarizeFinance([bill], bill.dueOn).totals.overdue, 0);
  assert.equal(summarizeFinance([settlement], bill.dueOn).totals.credit, 55);
});

test('unbilled intervals merge overlapping tariffs and estimates and reopen cancelled gaps', () => {
  const readings = [5, 3, 1].map(n => ({ subscription: 'a', readingDate: parseDate('1404-01-0' + n), value: n }));
  const line = (a, b) => ({ serviceCode: 'water', sourceId: 'a', water: { start: '1404-01-0' + a, end: '1404-01-0' + b } });
  const first = { ...bill, lines: [line(1, 2), line(1, 3), line(4, 5)] };
  const second = { ...bill, lines: [line(3, 4)] };
  assert.deepEqual(unbilledUsage([first, second], readings), []);
  assert.deepEqual(unbilledUsage([first, { ...second, status: 'cancelled' }], readings),
    [{ id: 'a', start: '1404-01-03', end: '1404-01-05', intervals: 1 }]);
});
