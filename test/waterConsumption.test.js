import test from 'node:test';
import assert from 'node:assert/strict';
import { parseJalaliDate } from '../src/utils/date.js';
import { averages, assessReading, consumptionWarning } from '../src/utils/waterConsumption.js';

const row = (date, value) => ({ readingDate: parseJalaliDate(date).toDate(), value });

test('daily averages use covered days and interpolate Jalali month boundaries', () => {
  const rows = [
    row('1402-01-01', 0), row('1403-01-01', 365),
    row('1403-06-01', 675), row('1403-08-01', 919), row('1404-01-01', 1669),
  ];
  const result = averages(rows);
  assert.equal(result.averageDailyConsumption, 1669 / 731);
  assert.equal(result.averageDailyConsumption12M, 1304 / 366);
  assert.equal(result.averageDailyConsumption6M, (30 * 4 + 750) / 180);
});

test('first reading has no baseline, next interval is measured without false alerts', () => {
  const start = row('1404-01-01', 0);
  assert.equal(assessReading([], start), null);
  assert.equal(averages([start]).averageDailyConsumption, null);
  const assessment = assessReading([start], row('1404-01-11', 100));
  assert.equal(assessment.daily, 10);
  assert.equal(consumptionWarning(assessment), null);
});

test('exactly 50 percent in either direction triggers warnings, zero remains a separate fault', () => {
  const history = [row('1404-01-01', 0), row('1404-01-11', 100)];
  for (const [value, expected] of [[150, -50], [250, 50], [151, null], [249, null]]) {
    const assessment = assessReading(history, row('1404-01-21', value));
    assert.deepEqual(assessment.alerts.map(a => a.deviation), expected ? [expected, expected, expected] : []);
    assert.equal(!!consumptionWarning(assessment), !!expected);
  }
  const zero = row('1404-01-21', 100);
  assert.match(consumptionWarning(assessReading(history, zero)), /خراب/);
  assert.equal(averages([...history, zero]).averageDailyConsumption, 10);
});
