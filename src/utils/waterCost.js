import moment from 'moment-jalaali';
import { parseDate } from './subscriptionFields.js';

function rounded(n, d) {
  const result = Number((n + d / 2n) / d);
  if (!Number.isSafeInteger(result)) throw new RangeError('مبلغ خارج از محدوده مجاز است.');
  return result;
}

// One subscription, [from, to). Tariffs are ordered by effectiveFrom.
export function waterCost(from, to, volume, tariffs) {
  if (!parseDate(from) || !parseDate(to) || from >= to || !Number.isSafeInteger(volume) || volume < 0) {
    throw new RangeError('بازه و حجم مصرف را بررسی کنید.');
  }
  if (!tariffs.length || tariffs[0].effectiveFrom > from) throw new RangeError('برای ابتدای دوره تعرفه‌ای ثبت نشده است.');
  const date = s => moment(s, 'jYYYY-jMM-jDD', true);
  const totalDays = date(to).diff(date(from), 'days');
  const lines = [];
  let allocated = 0;
  let elapsed = 0;
  for (const [i, tariff] of tariffs.entries()) {
    const start = tariff.effectiveFrom > from ? tariff.effectiveFrom : from;
    const boundary = tariffs[i + 1]?.effectiveFrom;
    const end = boundary && boundary < to ? boundary : to;
    if (start >= end) continue;
    const cursor = date(start);
    const stop = date(end);
    const days = stop.diff(cursor, 'days');
    // Common denominator for 29, 30 and 31 day months.
    const denominator = 29n * 30n * 31n;
    let units = 0n;
    while (cursor.isBefore(stop)) {
      const length = moment.jDaysInMonth(cursor.jYear(), cursor.jMonth());
      const count = Math.min(length - cursor.jDate() + 1, stop.diff(cursor, 'days'));
      units += BigInt(count) * (denominator / BigInt(length));
      cursor.add(count, 'days');
    }
    const fixed = rounded(units * BigInt(tariff.monthlyFixedFee), denominator);
    const usage = rounded(BigInt(volume) * BigInt(days) * BigInt(tariff.waterRate), BigInt(totalDays));
    const vat = rounded((BigInt(usage) + BigInt(fixed)) * BigInt(Math.round(tariff.vatRate * 100)), 10000n);
    elapsed += days;
    const cumulative = rounded(BigInt(volume) * BigInt(elapsed) * 1000n, BigInt(totalDays));
    lines.push({ tariff: tariff._id, title: tariff.title, start, end, days, volume: (cumulative - allocated) / 1000,
      waterRate: tariff.waterRate, monthlyFixedFee: tariff.monthlyFixedFee, vatRate: tariff.vatRate,
      feeMonths: Number(units) / Number(denominator), usage, fixed, vat, total: usage + fixed + vat });
    allocated = cumulative;
  }
  const total = lines.reduce((sum, line) => sum + line.total, 0);
  if (!Number.isSafeInteger(total)) throw new RangeError('مبلغ خارج از محدوده مجاز است.');
  return { totalDays, volume, lines, total };
}
