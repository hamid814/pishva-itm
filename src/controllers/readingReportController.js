import moment from 'moment-jalaali';
import WaterSubscription from '../models/WaterSubscription.js';
import WaterReading from '../models/WaterReading.js';
import { visitDate, parseDate, tehranToday } from '../utils/subscriptionFields.js';
import { formatJalaliDate } from '../utils/date.js';

export function summarizeVisits(branches, visits, today) {
  const agents = new Map(), streets = new Map();
  const rows = new Map(branches.map(b => [String(b._id), {
    id: b._id, street: b.street?.name ?? 'نامشخص', contracts: b.contracts.map(c => c.contractNumber),
    owner: b.contracts[0]?.user?.name ?? 'نامشخص', visits: [], read: false,
    last: b.latestReadingAt ? formatJalaliDate(b.latestReadingAt) : null,
    elapsed: b.latestReadingAt ? moment(today).diff(moment(b.latestReadingAt).startOf('day'), 'days') : null,
  }]));
  for (const v of visits) {
    const row = rows.get(String(v.subscription));
    if (!row || v.cancelled) continue;
    const date = formatJalaliDate(v.readingDate);
    const key = date + '/' + v.createdBy?._id;
    const name = v.createdBy?.name ?? 'نامشخص';
    const agent = agents.get(key) ?? { key, date, name, visits: 0, readings: 0, inaccessible: 0, estimates: 0 };
    const numeric = v.value != null && !v.isEstimated;
    agent.visits++;
    if (numeric) {
      agent.readings++;
      row.read = true;
    }
    if (v.isEstimated) agent.estimates++;
    if (v.status === 'inaccessible') agent.inaccessible++;
    agents.set(key, agent);
    row.visits.push({ id: v._id, date, name, status: v.status, value: v.value, estimated: v.isEstimated,
      missingPhoto: numeric && !v.hasPhoto, edited: !!v.changes?.some(c => c.action === 'edit') });
  }
  for (const row of rows.values()) {
    const street = streets.get(row.street) ?? { name: row.street, total: 0, read: 0 };
    street.total++;
    if (row.read) street.read++;
    streets.set(row.street, street);
  }
  return { rows: [...rows.values()], agents: [...agents.values()], streets: [...streets.values()] };
}

export async function readingReport(req, res) {
  const today = parseDate(tehranToday());
  const from = visitDate(req.query.from ?? formatJalaliDate(moment(today).subtract(29, 'days').toDate()));
  const to = visitDate(req.query.to ?? formatJalaliDate(today));
  if (!from || !to || from > to) return res.status(400).json({ message: 'بازه تاریخ تا امروز را بررسی کنید.' });
  const [branches, visits] = await Promise.all([
    WaterSubscription.find().sort({ street: 1, readingOrder: 1 }).select('street contracts latestReadingAt')
      .populate('street', 'name').populate({ path: 'contracts', select: 'contractNumber user',
        populate: { path: 'user', select: 'name' } }).lean(),
    WaterReading.find({ cancelled: { $ne: true },
      readingDate: { $gte: from, $lt: moment(to).add(1, 'day').toDate() } })
      .sort({ readingDate: -1 }).select('subscription readingDate status value isEstimated hasPhoto changes.action createdBy')
      .populate('createdBy', 'name').lean(),
  ]);
  res.set('Cache-Control', 'no-store').json({ from: formatJalaliDate(from), to: formatJalaliDate(to),
    ...summarizeVisits(branches, visits, today) });
}
