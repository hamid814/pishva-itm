import assert from 'node:assert/strict';
import test from 'node:test';
import { chargeCost, applyChargeDiscounts } from '../src/utils/chargeCost.js';

const id = n => String(n).padStart(24, '0');
const ownership = { _id: id(1), owner: id(2), startDate: '1402-01-01', endDate: null };
const contract = { _id: id(3), area: 2000, contractStartDate: ownership.startDate,
  ownershipHistory: [ownership] };
const tariff = { _id: id(4), title: 'عمومی', fixedAmount: 12000000, ratePerSquareMeter: 60000,
  effectiveFrom: '1402-01-01', effectiveTo: '1405-12-29' };
const services = ['charge-fixed', 'charge-variable'].map((code, i) => ({
  _id: id(5 + i), code, title: code, unit: i ? 'مترمربع' : 'قرارداد', isActive: true,
  sourceType: 'Contract', vatExempt: true, hasLevies: false,
}));
const run = (options = {}) => chargeCost({ contract, services, tariffs: [tariff],
  periodStart: '1402-01-01', periodEnd: '1402-12-29', ...options });
const one = options => {
  const result = run(options);
  assert.deepEqual(result.errors, []);
  assert.equal(result.candidates.length, 1);
  return result.candidates[0];
};
const amounts = options => one(options).lines.map(l => l.amount);
const cover = (start, end, status = 'issued') => ({ contractId: contract._id, start, end, status });
const transfer = date => ({ ...contract, ownershipHistory: [
  { ...ownership, endDate: date }, { _id: id(7), owner: id(8), startDate: date },
] });

test('annual and monthly amounts use actual Jalali lengths', () => {
  for (const calculationMethod of ['monthly', 'daily']) {
    for (const year of [1402, 1403]) {
      const bill = one({ calculationMethod, periodStart: year + '-01-01',
        periodEnd: year === 1402 ? '1402-12-29' : '۱۴۰۳-۱۲-۳۰' });
      assert.equal(bill.total, 132000000);
      assert.equal(bill.lines.length, 2);
      assert.equal(bill.lines[0].charge.days, year === 1402 ? 365 : 366);
      assert.deepEqual(bill.lines[1].charge.periodFactor, { numerator: '1', denominator: '1' });
    }
  }
  for (const [month, length] of [['01', 31], ['07', 30], ['12', 29]]) {
    assert.deepEqual(amounts({ periodStart: '1402-' + month + '-01', periodEnd: '1402-' + month + '-' + length }),
      [1000000, 10000000]);
  }
  assert.deepEqual(amounts({ periodEnd: '1402-03-31' }), [3000000, 30000000]);
  assert.deepEqual(amounts({ periodStart: '1402-01-16', periodEnd: '1402-03-31' }), [2516129, 25161290]);
  assert.deepEqual(amounts({ periodEnd: '1402-01-31', calculationMethod: 'daily' }), [1019178, 10191781]);
  const leap = one({ periodStart: '1403-12-30', periodEnd: '1403-12-30', calculationMethod: 'daily' });
  assert.equal(leap.lines[0].charge.periodFactor.denominator, '366');
});

test('contract boundaries, independent contracts and ownership changes', () => {
  assert.match(run({ periodStart: '1401-01-01', periodEnd: '1401-12-29' }).reason, /خارج/);
  const other = one({ contract: { ...contract, _id: id(9), isActive: false } });
  assert.equal(other.total, one().total);
  assert.notEqual(other.contractId, one().contractId);
  assert.equal(one({ contract: { ...contract, contractEndDate: '1402-01-01' } }).lines[0].charge.days, 1);
  assert.equal(one({ contract: { ...contract, contractStartDate: '1402-01-16',
    contractEndDate: '1402-03-31', ownershipHistory: [{ ...ownership, startDate: '1402-01-16' }] } }).total, 27677419);
  const halves = run({ contract: transfer('1402-07-01') }).candidates;
  assert.deepEqual(halves.map(c => [c.contractor, c.total]), [[id(2), 66000000], [id(8), 66000000]]);
  const split = run({ contract: transfer('1402-01-16'), periodEnd: '1402-01-31' }).candidates;
  assert.deepEqual(split.map(c => c.lines[0].charge.days), [15, 16]);
  assert.equal(split[0].end, split[1].start);
  assert.equal(split[1].lines[0].amount, 516129);
});

test('union coverage, active states, disjoint suggestions, adjacency and method change', () => {
  const quarter = cover('1402-01-01', '1402-04-01');
  const half = coverage => run({ periodEnd: '1402-06-31', coverage });
  const partial = half([quarter, quarter, cover('1402-02-01', '1402-03-01', 'paid')]);
  assert.equal(partial.requiresConfirmation, true);
  assert.deepEqual(partial.free, [{ start: '1402-04-01', end: '1402-07-01' }]);
  const split = half([cover('1402-03-01', '1402-05-01', 'partial')]);
  assert.deepEqual(split.candidates.map(c => [c.start, c.end]),
    [['1402-01-01', '1402-03-01'], ['1402-05-01', '1402-07-01']]);
  const full = half([cover('1402-03-01', '1402-07-01', 'paid'), quarter]);
  assert.equal(full.candidates.length, 0);
  assert.match(full.reason, /تمام/);
  assert.deepEqual(half([{ ...quarter, status: 'draft' }, { ...quarter, status: 'cancelled' },
    { ...quarter, contractId: id(11) }, cover('1402-07-01', '1402-08-01')]), half([]));
  const changed = half([{ ...cover('1402-07-01', '1402-08-01'), calculationMethod: 'daily' }]);
  assert.equal(changed.requiresConfirmation, true);
  assert.match(changed.warnings[0], /روش/);
});

test('tariff and year splits preserve historical snapshots and independent rounding', () => {
  const tariffs = [{ ...tariff, effectiveTo: '1402-06-31' },
    { ...tariff, _id: id(10), effectiveFrom: '1402-07-01', fixedAmount: 24000000 }];
  const bill = one({ tariffs: [...tariffs].reverse() });
  assert.equal(bill.lines.length, 4);
  assert.equal(bill.lines[2].charge.tariff, id(10));
  assert.equal(bill.total, 138000000);
  assert.deepEqual(one({ periodStart: '1402-12-29', periodEnd: '1403-01-01', calculationMethod: 'daily' })
    .lines.map(l => l.charge.periodFactor.denominator), ['365', '365', '366', '366']);
  const tiny = { ...tariff, fixedAmount: 12, ratePerSquareMeter: 0 };
  const split = one({ periodStart: '1402-07-01', periodEnd: '1402-07-30', tariffs: [
    { ...tiny, effectiveTo: '1402-07-15' }, { ...tiny, _id: id(11), effectiveFrom: '1402-07-16' },
  ] });
  assert.deepEqual(split.lines.map(l => l.amount), [1, 0, 1, 0]);
  assert.equal(split.total, 2);
  assert.equal(one({ periodStart: '1402-07-01', periodEnd: '1402-07-30', tariffs: [tiny] }).total, 1);
  assert.doesNotThrow(() => JSON.stringify(split));
});

test('invalid sources block affected ranges without guessing or dropping valid owners', () => {
  const result = run({ contract: transfer('1402-07-01'), tariffs: [{ ...tariff, effectiveTo: '1402-06-31' }] });
  assert.equal(result.candidates.length, 1);
  assert.equal(result.totals.total, 66000000);
  assert.match(result.errors[0].message, /تعرفه/);
  assert.match(run({ tariffs: [tariff, tariff] }).errors[0].message, /هم‌پوشانی/);
  for (const ownershipHistory of [[], [ownership, ownership]]) {
    assert.match(run({ contract: { ...contract, ownershipHistory } }).errors[0].message, /مالکیت/);
  }
  assert.match(run({ services: [] }).errors[0].message, /خدمت/);
  assert.match(run({ tariffs: [{ ...tariff, fixedAmount: Number.MAX_SAFE_INTEGER }] }).errors[0].message, /مبلغ/);
  for (const patch of [{ calculationMethod: 'other' }, { roundingUnit: 25 }, { periodEnd: '1402-12-30' },
    { contract: { ...contract, area: 1.234 } }, { contract: { ...contract, contractStartDate: null } }]) {
    assert.throws(() => run(patch), RangeError);
  }
});

test('half-up rounding, exact fractions, decimal area and natural zero', () => {
  for (const roundingUnit of [1, 10, 100, 1000]) {
    assert.equal(amounts({ roundingUnit, periodEnd: '1402-01-31',
      tariffs: [{ ...tariff, fixedAmount: 6 * roundingUnit }] })[0], roundingUnit);
  }
  const line = one({ periodEnd: '1402-01-31', tariffs: [{ ...tariff, ratePerSquareMeter: 10000 }] }).lines[1];
  assert.deepEqual(line.charge.effectiveUnitRate, { numerator: '2500', denominator: '3' });
  assert.equal(line.amount, 1666667);
  assert.equal(amounts({ contract: { ...contract, area: 1.15 }, tariffs: [{ ...tariff, ratePerSquareMeter: 10 }] })[1], 12);
  const zero = run({ tariffs: [{ ...tariff, fixedAmount: 1, ratePerSquareMeter: 0 }], roundingUnit: 10 });
  assert.equal(zero.candidates.length, 0);
  assert.match(zero.warnings[0], /صفر/);
});

test('line discounts follow rounding, never mutate the original or exempt a whole bill', () => {
  const bill = one({ periodEnd: '1402-03-31' });
  const net = applyChargeDiscounts(bill, [500000, 4500000]);
  assert.equal(net.total, 28000000);
  assert.equal(net.discount, 5000000);
  assert.equal(bill.total, 33000000);
  assert.equal(applyChargeDiscounts(bill, [3000000, 0]).total, 30000000);
  for (const discounts of [[-1, 0], [3000001, 0], [3000000, 30000000], [1.5, 0], []]) {
    assert.throws(() => applyChargeDiscounts(bill, discounts), RangeError);
  }
});
