import test from 'node:test';
import assert from 'node:assert/strict';
import { waterCost } from '../src/utils/waterCost.js';

const base = { effectiveFrom: '1402-01-01', waterRate: 285000, monthlyFixedFee: 2500000, vatRate: 10 };

test('full Jalali months including leap Esfand charge exactly one fee', () => {
  for (const [from, to, days] of [['1402-12-01', '1403-01-01', 29], ['1403-12-01', '1404-01-01', 30],
    ['1404-01-01', '1404-02-01', 31], ['1404-07-01', '1404-08-01', 30]]) {
    const result = waterCost(from, to, 100, [base]);
    assert.equal(result.totalDays, days);
    assert.equal(result.total, 34100000);
    assert.equal(result.lines[0].vat, 3100000);
  }
});

test('split across New Year, mid-month and exact end boundary', () => {
  const tariffs = [base, { ...base, effectiveFrom: '1404-01-01', waterRate: 300000 },
    { ...base, effectiveFrom: '1404-01-03', monthlyFixedFee: 3100000 },
    { ...base, effectiveFrom: '1404-01-05' }];
  const { lines } = waterCost('1403-12-29', '1404-01-05', 1, tariffs);
  assert.deepEqual(lines.map(l => l.volume), [0.333, 0.334, 0.333]);
  assert.deepEqual(lines.map(l => l.usage), [95000, 100000, 95000]);
  assert.deepEqual(lines.map(l => l.fixed), [166667, 161290, 200000]);
  assert.equal(waterCost('1403-12-29', '1404-01-05', 0, [base]).lines[0].fixed, 489247);
});

test('missing tariff, invalid date, reversed dates and negative volume are rejected', () => {
  for (const [from, to, volume] of [['1401-01-01','1403-01-01',1], ['1402-12-30','1403-01-01',1],
    ['1403-01-01','1403-01-01',1], ['1403-01-01','1403-01-02',-1]]) {
    assert.throws(() => waterCost(from, to, volume, [base]), RangeError);
  }
});
