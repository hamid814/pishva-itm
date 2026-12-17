import { consumptionSeries } from '../src/controllers/consumptionReportController.js';
import { parseDate } from '../src/utils/subscriptionFields.js';
import { summarizeVisits } from '../src/controllers/readingReportController.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { equipmentReport } from '../src/controllers/waterReportController.js';

test('consumption splits across leap Esfand, excludes zero intervals and does not extrapolate', () => {
  const reading = (date, value) => ({ subscription: 'a', readingDate: parseDate(date), value });
  const result = consumptionSeries([
    reading('1403-12-26', 10), reading('1404-01-03', 80), reading('1404-01-05', 80),
    reading('1404-01-07', 90),
  ], parseDate('1403-12-29'), parseDate('1404-01-06')).get('a');
  assert.deepEqual(result.months, { '1403-12': 20, '1404-01': 25 });
  assert.equal(result.covered, 5);
  assert.equal(result.previous, 30);
  assert.equal(result.previousDays, 3);
  assert.equal(result.volume, 45);
});

test('reader progress counts each shared connection once, excludes cancellations and distinguishes recalculation', () => {
  const readingDate = parseDate('1404-01-01');
  const branch = { _id: 1, contracts: [{ contractNumber: 1 }, { contractNumber: 2 }],
    street: { name: 'A' }, latestReadingAt: readingDate };
  const entry = { subscription: 1, readingDate, createdBy: { _id: 1, name: 'reader' } };
  const result = summarizeVisits([branch, { ...branch, _id: 2, latestReadingAt: null }], [
    { ...entry, value: 0, changes: [{ action: 'edit' }] },
    { ...entry, readingDate: parseDate('1403-12-30'), value: 1, hasPhoto: true, changes: [{ action: 'recalculate' }] },
    { ...entry, subscription: 2, status: 'inaccessible' },
    { ...entry, subscription: 2, value: 3, cancelled: true },
    { ...entry, subscription: 2, isEstimated: true },
  ], parseDate('1404-01-03'));
  assert.deepEqual(result.streets, [{ name: 'A', total: 2, read: 1 }]);
  assert.equal(result.agents.length, 2);
  assert.equal(result.agents[0].readings, 1);
  assert.equal(result.agents[0].estimates, 1);
  assert.equal(result.agents[0].inaccessible, 1);
  assert.equal(result.rows[0].elapsed, 2);
  assert.equal(result.rows[1].elapsed, null);
  assert.deepEqual(result.rows[0].visits.map(v => [v.missingPhoto, v.edited]), [[true, true], [false, false]]);
});

test('street equipment counts shared branches once and excludes contracts served elsewhere', () => {
  const branch = { street: 'a', branchSize: 1, connectionStatus: 'connected', meterType: 'normal' };
  const rows = [
    { ...branch, contracts: [1, 2], meterType: 'smart', hasShutoffValve: true, latestMeterStatus: 'damaged' },
    { ...branch, contracts: [3], branchSize: 0.5, latestMeterStatus: 'missing', connectionStatus: null },
    { ...branch, contracts: [4], latestMeterStatus: 'illegal-connection', connectionStatus: 'disconnected' },
    { ...branch, contracts: [5], street: 'b' },
  ];
  const result = equipmentReport(rows, [1, 2, 3, 4, 5, 6].map(_id => ({ _id })), 'a');
  assert.deepEqual(result.totals, { branches: 3, shared: 1, unserved: 1, smart: 1, normal: 1,
    valve: 1, missing: 1, damaged: 1, illegal: 1, connected: 1, disconnected: 1, unknown: 1 });
  assert.deepEqual(result.sizes, [{ size: 0.5, count: 1 }, { size: 1, count: 2 }]);
});
