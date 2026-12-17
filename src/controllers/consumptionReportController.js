import moment from 'moment-jalaali';
import WaterSubscription from '../models/WaterSubscription.js';
import WaterReading from '../models/WaterReading.js';
import { normalizeDigits } from '../utils/normalize.js';
import { parseDate, tehranToday } from '../utils/subscriptionFields.js';
import { formatJalaliDate } from '../utils/date.js';

const day = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;

export function consumptionSeries(readings, from, to) {
  const start = day(from), end = day(to);
  const previous = start - (end - start);
  const result = new Map();
  const last = new Map();
  for (const reading of readings) {
    const key = String(reading.subscription);
    const before = last.get(key);
    last.set(key, reading);
    if (!before) continue;
    const a = day(before.readingDate), b = day(reading.readingDate);
    if (b <= previous || a >= end || b <= a || reading.value <= before.value) continue;
    const rate = (reading.value - before.value) / (b - a);
    const row = result.get(key) ?? { months: {}, covered: 0, volume: 0, previous: 0, previousDays: 0 };
    result.set(key, row);
    const priorDays = Math.max(0, Math.min(start, b) - Math.max(previous, a));
    row.previous += rate * priorDays;
    row.previousDays += priorDays;
    // Only interpolate between actual readings. Every interval excludes its end day.
    let cursor = a < start ? from : before.readingDate;
    while (day(cursor) < Math.min(end, b)) {
      const month = formatJalaliDate(cursor).slice(0, 7);
      const next = moment(cursor).startOf('jMonth').add(1, 'jMonth').toDate();
      const days = Math.min(end, b, day(next)) - day(cursor);
      row.months[month] = (row.months[month] ?? 0) + rate * days;
      row.volume += rate * days;
      row.covered += days;
      cursor = next;
    }
  }
  return result;
}

export async function consumptionReport(req, res) {
  const today = tehranToday();
  const { from = formatJalaliDate(moment(parseDate(today)).subtract(365, 'days').toDate()), to = today } = req.query;
  const start = parseDate(from), end = parseDate(to);
  if (!start || !end || start >= end || normalizeDigits(to) > today) {
    return res.status(400).json({ message: 'تاریخ شروع باید قبل از پایان و پایان حداکثر امروز باشد.' });
  }
  const [branches, readings] = await Promise.all([
    WaterSubscription.find().select('contracts street').populate('street', 'name')
      .populate({ path: 'contracts', select: 'contractNumber area businessType user', populate: { path: 'user', select: 'name' } }).lean(),
    WaterReading.find({ cancelled: { $ne: true }, isEstimated: false, value: { $type: 'number' } })
      .select('subscription readingDate value -_id').sort({ subscription: 1, readingDate: -1 }).lean(),
  ]);
  const series = consumptionSeries(readings.reverse(), start, end);
  const days = day(end) - day(start);
  const rows = branches.map(branch => {
    const contracts = branch.contracts;
    const types = new Set(contracts.map(c => c.businessType || 'نامشخص'));
    return { id: branch._id, street: branch.street?.name ?? 'نامشخص',
      contractor: contracts[0]?.user?.name ?? 'نامشخص', contracts: contracts.map(c => c.contractNumber),
      activity: types.size > 1 ? 'مشترک با فعالیت‌های متفاوت' : [...types][0] ?? 'نامشخص',
      area: contracts.reduce((sum, c) => sum + c.area, 0),
      ...series.get(String(branch._id)) };
  });
  res.set('Cache-Control', 'no-store').json({ rows, days, from: normalizeDigits(from), to: normalizeDigits(to),
    previousFrom: formatJalaliDate(moment(start).subtract(days, 'days').toDate()) });
}
