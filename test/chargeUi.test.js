import assert from 'node:assert/strict';
import test from 'node:test';
import { canIssue, lastDay, lineTotals, selectRows } from '../client/src/components/pages/charge/charge.js';
import { availableBillForms } from '../client/src/components/pages/billing/services.js';
import { report } from '../client/src/components/pages/users/fileReport.js';

test('charge form requires all grants and leaves the water choice independent', () => {
  const grants = ['bills.read', 'bills.create', 'charge.billing.create'];
  assert.equal(canIssue(grants), true);
  assert.deepEqual(availableBillForms(grants).map(x => x.code), ['charge']);
  for (const grant of grants) assert.equal(canIssue(grants.filter(p => p !== grant)), false);
  assert.deepEqual(availableBillForms([...grants, 'water.subscriptions.read']).map(x => x.code), ['water', 'charge']);
});

test('select and clear one page without losing other contract selections', () => {
  const page = Array.from({ length: 10 }, (_, i) => ({ _id: String(i), area: 10 }));
  const first = selectRows({}, page, true);
  const both = selectRows(first, [{ _id: '10', area: 25.5 }], true);
  assert.equal(Object.keys(first).length, 10);
  assert.equal(Object.values(both).reduce((n, c) => n + c.area, 0), 125.5);
  assert.deepEqual(Object.keys(selectRows(both, page, false)), ['10']);
});

test('display inclusive dates and keep row discounts exact across editing and print', () => {
  assert.equal(lastDay('1404-01-01'), '1403-12-30');
  assert.equal(lastDay('1403-01-01'), '1402-12-29');
  const lines = [{ amount: 3000000 }, { amount: 30000000, discount: 4500000 }];
  assert.equal(lineTotals(lines, { 0: '۵۰۰۰۰۰' }).total, 28000000);
  for (const input of [['-1'], ['1.5'], ['3000001'], ['3000000', '30000000']]) {
    assert.equal(lineTotals(lines, input).valid, false);
  }
  const bill = { number: '1', status: 'issued', issuedOn: '1404-01-01',
    lines: [{ _id: 'l', serviceTitle: 'شارژ ثابت', contracts: ['c'], total: 90, paid: 0, discount: 10,
      charge: { start: '1403-12-01', end: '1404-01-01' } }] };
  const view = report({ contracts: [{ _id: 'c', contractNumber: 10 }],
    bills: [bill, { ...bill, status: 'draft' }], today: '1404-01-01' }, '', '', '', '');
  assert.equal(view.charges.length, 1);
  assert.deepEqual(view.charges[0].slice(3), ['1403-12-01', '1403-12-30', 10, 90, 0]);
});
