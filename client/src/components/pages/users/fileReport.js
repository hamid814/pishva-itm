import { lastDay } from '../charge/charge.js';
import { methods, states } from '../paymentLabels.js';

const labels = { issued: 'صادرشده', paid: 'تسویه', partial: 'پرداخت ناقص', cancelled: 'باطل', draft: 'پیش‌نویس' };
const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
const valid = b => ['issued', 'partial', 'paid'].includes(b.status);

// Keep the preceding reading even when it falls before the selected date range.
export function readingVolumes(readings, subscriptions, from, to) {
  const meters = new Map(subscriptions.map(s => [s._id, s]));
  const previous = new Map();
  const dates = new Map();
  for (const reading of readings) {
    const { subscription, readingDate, value } = reading;
    if (!meters.has(subscription)) continue;
    const start = previous.get(subscription);
    previous.set(subscription, reading);
    if (!start || value < start.value || (from && readingDate < from) || (to && readingDate > to)) continue;
    const volume = value - start.value;
    const point = dates.get(readingDate) ?? [readingDate, 0, []];
    point[1] += volume;
    point[2].push({ meter: meters.get(subscription), start, end: reading, volume });
    dates.set(readingDate, point);
  }
  return [...dates.values()].sort(([a], [b]) => a.localeCompare(b));
}

export function report(data, contract, branch, from, to) {
  const within = date => (!from || date >= from) && (!to || date <= to);
  const names = new Map(data.contracts.map(c => [c._id, String(c.contractNumber)]));
  const numbers = ids => ids.map(id => names.get(id) || '—').join('، ');
  const meter = s => s.meterSerialNumber || [s.street?.name, s.readingOrder].join(' · ');
  const meters = new Map(data.subscriptions?.map(s => [s._id, meter(s)]));
  const subscriptions = data.subscriptions?.filter(s => (!contract || s.contracts.includes(contract)) && (!branch || s._id === branch));
  const contracts = data.contracts.filter(c => (!contract || c._id === contract) &&
    (!branch || subscriptions?.some(s => s.contracts.includes(c._id))));
  const bills = (data.bills || []).map(b => {
    const lines = b.lines.filter(l => (!contract || l.contracts.includes(contract)) && (!branch || l.sourceId === branch));
    const total = sum(lines, 'total'), paid = sum(lines, 'paid');
    return { ...b, lines, total, paid, debt: valid(b) ? total - paid : 0 };
  }).filter(b => b.lines.length);
  const selected = bills.filter(b => within(b.issuedOn));
  const active = selected.filter(valid);
  const water = [], charges = [], debtRows = [];
  for (const b of active) for (const l of b.lines) {
    const ref = [b.number, numbers(l.contracts), meters.get(l.sourceId)];
    if (l.serviceCode === 'water' && l.water && !b.settledBy) {
      water.push([...ref, l.water.start, l.water.end, l.water.isEstimated ? 'مصرف برآوردی' : 'قرائت واقعی', l.quantity]);
    }
    if (l.charge) charges.push([b.number, numbers(l.contracts), l.serviceTitle, l.charge.start,
      lastDay(l.charge.end), l.discount ?? 0, l.total, l.paid]);
    if (l.total !== l.paid) debtRows.push([...ref, l.serviceTitle, l.charge?.start ?? l.water?.start,
      l.charge ? lastDay(l.charge.end) : l.water?.end, b.dueOn,
      b.dueOn < data.today ? 'گذشته' : 'جاری', l.total, l.paid, l.total - l.paid]);
  }
  const lines = new Set(bills.flatMap(b => b.lines.map(l => l._id)));
  const billNumbers = new Map(bills.map(b => [b._id, b.number]));
  const entries = bills.filter(valid).map(b => [b.issuedOn, 'قبض ' + b.number, b.total, 0]);
  const payments = [];
  for (const p of data.payments || []) {
    const rows = (p.allocations || []).filter(a => lines.has(a.line));
    if ((branch || contract) && !rows.length && !billNumbers.has(p.bill)) continue;
    const applied = p.status === 'approved' ? sum(rows, 'amount') : 0;
    const credit = applied + (contract || branch ? 0 : (p.unallocated ?? 0));
    if (credit > 0) entries.push([p.receivedOn, 'پرداخت ' + p.tracking, 0, credit]);
    if (within(p.receivedOn)) payments.push([p.receivedOn, p.tracking, billNumbers.get(p.bill), methods[p.method], states[p.status], p.amount, applied]);
  }
  let balance = 0;
  const ledger = [];
  for (const entry of entries.sort((a,b) => a[0].localeCompare(b[0]))) {
    balance += entry[2] - entry[3];
    if (within(entry[0])) ledger.push([...entry, balance]);
  }
  const debt = sum(active, 'debt');
  const overdue = sum(active.filter(b => b.dueOn < data.today), 'debt');
  return { contracts, subscriptions, numbers, meter, water, debtRows, payments, ledger, debt, overdue,
    volume: water.reduce((n,r) => n + r.at(-1), 0), total: sum(active, 'total'), paid: sum(active, 'paid'),
    charges, bills: selected.map(b => [b.number, b.issuedOn, b.dueOn, labels[b.status], b.total, b.paid, b.debt]) };
}
