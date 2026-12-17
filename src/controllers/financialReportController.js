import Bill from '../models/Bill.js';
import WaterReading from '../models/WaterReading.js';
import WaterSubscription from '../models/WaterSubscription.js';
import { parseDate, tehranToday } from '../utils/subscriptionFields.js';
import { normalizeDigits } from '../utils/normalize.js';
import { formatJalaliDate } from '../utils/date.js';

const codes = ['water', 'water-fee'];

export function summarizeFinance(bills, today, from = '', to = '') {
  const totals = { issued: 0, paid: 0, fees: 0, tax: 0, feesPaid: 0, taxPaid: 0, overdue: 0, debt: 0, credit: 0 };
  const owners = new Map(), invoices = [];
  for (const bill of bills) {
    if (bill.status === 'draft' || bill.issuedOn < from || (to && bill.issuedOn > to)) continue;
    const lines = bill.lines.filter(l => codes.includes(l.serviceCode));
    if (!lines.length) continue;
    const name = bill.contractor?.name ?? 'نامشخص';
    const id = String(bill.contractor?._id ?? bill._id);
    const cancelled = bill.status === 'cancelled';
    const row = { number: bill.number, issuedOn: bill.issuedOn, dueOn: bill.dueOn, name, cancelled,
      estimated: lines.some(l => l.water?.isEstimated), settlement: !!bill.settlementOf, total: 0, paid: 0 };
    for (const l of lines) {
      row.total += l.total;
      if (cancelled) continue;
      row.paid += l.paid;
      const tax = l.tax - (l.deductedTax ?? 0);
      // A partial allocation includes VAT in proportion to this line's gross amount.
      const paidTax = l.total > 0 && l.paid ? Number((BigInt(l.paid) * BigInt(tax) + BigInt(Math.floor(l.total / 2))) / BigInt(l.total)) : 0;
      totals.tax += tax;
      totals.taxPaid += paidTax;
      if (l.serviceCode === 'water-fee') {
        totals.fees += l.amount - (l.deduction ?? 0);
        totals.feesPaid += l.paid - paidTax;
      }
    }
    row.balance = cancelled ? 0 : row.total - row.paid;
    row.overdue = row.balance > 0 && bill.dueOn < today;
    invoices.push(row);
    if (cancelled) continue;
    totals.issued += row.total;
    totals.paid += row.paid;
    const owner = owners.get(id) ?? { id, name, balance: 0, overdue: 0 };
    owner.balance += row.balance;
    if (row.overdue) owner.overdue += row.balance;
    owners.set(id, owner);
  }
  for (const owner of owners.values()) {
    totals.debt += Math.max(0, owner.balance);
    totals.credit += Math.max(0, -owner.balance);
    totals.overdue += owner.overdue;
  }
  return { totals, invoices, debtors: [...owners.values()].filter(o => o.balance > 0).sort((a, b) => b.balance - a.balance) };
}

export function unbilledUsage(bills, readings) {
  const periods = new Map(), last = new Map(), gaps = new Map();
  for (const bill of bills) {
    if (bill.status === 'cancelled' || bill.status === 'draft') continue;
    for (const l of bill.lines) {
      if (l.serviceCode !== 'water' || !l.water) continue;
      const id = String(l.sourceId);
      if (!periods.has(id)) periods.set(id, []);
      periods.get(id).push(l.water);
    }
  }
  for (const [id, ranges] of periods) {
    const merged = [];
    for (const { start, end } of ranges.sort((a, b) => a.start.localeCompare(b.start))) {
      const tail = merged.at(-1);
      if (!tail || tail.end < start) merged.push({ start, end });
      else if (tail.end < end) tail.end = end;
    }
    periods.set(id, merged);
  }
  for (const r of readings) {
    const id = String(r.subscription);
    const next = last.get(id);
    last.set(id, r);
    if (!next || next.value <= r.value) continue;
    const start = formatJalaliDate(r.readingDate), end = formatJalaliDate(next.readingDate);
    let cursor = start;
    const ranges = periods.get(id) ?? [];
    // Readings are newest first. Later periods cannot cover any earlier interval.
    while (ranges.length && ranges.at(-1).start >= end) ranges.pop();
    for (let i = ranges.length - 1; i >= 0 && ranges[i].end > start; i--) {
      if (ranges[i].start <= start) cursor = ranges[i].end;
    }
    if (cursor < end) {
      const gap = gaps.get(id) ?? { id, end, intervals: 0 };
      gap.start = cursor;
      gap.intervals++;
      gaps.set(id, gap);
    }
  }
  return [...gaps.values()];
}

export async function financialReport(req, res) {
  const { from = '', to = '' } = req.query;
  if ([from, to].some(v => v !== '' && !parseDate(v)) || (to && normalizeDigits(from) > normalizeDigits(to))) {
    return res.status(400).json({ message: 'بازه تاریخ صدور معتبر نیست.' });
  }
  const bills = await Bill.find({ status: { $ne: 'draft' }, 'lines.serviceCode': { $in: codes } })
    .select('number contractor status issuedOn dueOn settlementOf lines.serviceCode lines.sourceId lines.water lines.amount lines.tax lines.total lines.paid lines.deduction lines.deductedTax')
    .populate('contractor', 'name').sort({ issuedOn: -1, createdAt: -1 }).lean();
  const readings = await WaterReading.find({ cancelled: { $ne: true }, isEstimated: false, value: { $type: 'number' } })
    .sort({ subscription: 1, readingDate: -1 }).select('subscription readingDate value -_id').lean();
  const gaps = unbilledUsage(bills, readings);
  const branches = await WaterSubscription.find({ _id: { $in: gaps.map(g => g.id) } }).select('contracts')
    .populate({ path: 'contracts', select: 'contractNumber user', populate: { path: 'user', select: 'name' } }).lean();
  const contracts = new Map(branches.map(b => [String(b._id), b.contracts]));
  const unbilled = gaps.map(g => ({ ...g, name: contracts.get(g.id)?.[0]?.user?.name ?? 'نامشخص',
    numbers: contracts.get(g.id)?.map(c => c.contractNumber) ?? [] }));
  const today = tehranToday();
  res.set('Cache-Control', 'no-store').json({ today, from: normalizeDigits(from), to: normalizeDigits(to), unbilled,
    ...summarizeFinance(bills, today, normalizeDigits(from), normalizeDigits(to)) });
}
