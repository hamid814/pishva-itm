import test from 'node:test';
import assert from 'node:assert/strict';
import { parseJalaliDate } from '../src/utils/date.js';
import { averages, assessReading, consumptionWarning } from '../src/utils/waterConsumption.js';

const row = (date, value) => ({ readingDate: parseJalaliDate(date).toDate(), value });

test('configured history minimum and alert threshold apply to each window', () => {
  const prior = [row('1404-01-01', 0), row('1404-01-02', 10)];
  const current = row('1404-01-03', 23);
  assert.equal(assessReading(prior, current, { alertPercent: 30 }).alerts.length, 3);
  assert.equal(assessReading(prior, current, { alertPercent: 31 }).alerts.length, 0);
  assert.equal(assessReading(prior, current, { alertPercent: 30, minReadings: 3 }).alerts.length, 0);
  assert.equal(averages(prior, 3).averageDailyConsumption, null);
});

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

test('exactly 50 percent in either direction triggers warnings, zero warrants review without diagnosing damage', () => {
  const history = [row('1404-01-01', 0), row('1404-01-11', 100)];
  for (const [value, expected] of [[150, -50], [250, 50], [151, null], [249, null]]) {
    const assessment = assessReading(history, row('1404-01-21', value));
    assert.deepEqual(assessment.alerts.map(a => a.deviation), expected ? [expected, expected, expected] : []);
    assert.equal(!!consumptionWarning(assessment), !!expected);
  }
  const zero = row('1404-01-21', 100);
  const warning = consumptionWarning(assessReading(history, zero));
  assert.match(warning, /صفر/);
  assert.doesNotMatch(warning, /خراب/);
  assert.equal(averages([...history, zero]).averageDailyConsumption, 10);
});
