import { normalizeDigits } from './normalize.js';

export function available(payment) {
  const returned = (payment.cheques ?? []).reduce((n, c) => n + (c.status === 'returned' ? c.amount : 0), 0);
  return payment.amount - returned - (payment.allocations ?? []).reduce((n, row) => n + row.amount, 0);
}

export function returnRows(payment, cheque) {
  let needed = cheque.amount - available(payment);
  const rows = [];
  for (const row of [...(payment.allocations ?? [])].reverse()) {
    if (needed <= 0) break;
    const amount = Math.min(row.amount, needed);
    rows.push({ ...row, amount });
    needed -= amount;
  }
  if (needed > 0) throw new RangeError('مبلغ چک با تخصیص‌ها سازگار نیست.');
  return rows;
}

export function subtractRows(allocations, rows) {
  const result = allocations.map(row => ({ ...row }));
  for (const row of rows) {
    const target = result.findLast(r => String(r.line) === String(row.line) && r.amount > 0);
    if (!target || target.amount < row.amount) throw new RangeError('تخصیص معتبر نیست.');
    target.amount -= row.amount;
  }
  return result.filter(r => r.amount);
}

export function planAllocation(payment, bills, mode, input = []) {
  if (!['manual', 'fifo'].includes(mode) || !Array.isArray(input)) throw new RangeError('روش تخصیص معتبر نیست.');
  const manual = new Map();
  if (mode === 'manual') {
    for (const row of input) {
      const value = normalizeDigits(row?.amount).trim();
      if (typeof row?.line !== 'string' || manual.has(row.line) || !['number', 'string'].includes(typeof row.amount) ||
          !/^\d+$/.test(value) || !Number.isSafeInteger(+value) || +value <= 0) {
        throw new RangeError('مبلغ هر ردیف باید عدد صحیح مثبت و ردیف‌ها غیرتکراری باشند.');
      }
      manual.set(row.line, +value);
    }
  }
  let remaining = available(payment);
  const rows = [];
  for (const bill of bills) {
    let balance = bill.total - bill.paid;
    if (balance <= 0 || !['issued', 'partial'].includes(bill.status) ||
        String(bill.contractor) !== String(payment.contractor)) continue;
    for (const line of bill.lines) {
      const key = String(line._id);
      const max = Math.min(remaining, balance, line.total - line.paid);
      const amount = mode === 'manual' ? manual.get(key) : max;
      if (!amount || amount <= 0) continue;
      if (amount > max) throw new RangeError('مبلغ از مانده ردیف، قبض یا پرداخت بیشتر است.');
      manual.delete(key);
      rows.push({ line: line._id, bill: bill._id, number: bill.number, service: line.serviceTitle,
        amount, version: bill.__v });
      remaining -= amount;
      balance -= amount;
    }
  }
  if (manual.size || !rows.length) throw new RangeError('ردیف قابل تخصیص انتخاب نشده یا مانده تغییر کرده است.');
  return { rows, remaining };
}

// One versioned write per bill. A retry can recognize a completed write by its operation id.
export function billChanges(bill, rows, reverse, operationId) {
  const changes = {};
  let paid = bill.paid;
  for (const row of rows) {
    const index = bill.lines.findIndex(l => String(l._id) === String(row.line));
    const line = bill.lines[index];
    if (!line) throw new RangeError('ردیف قبض پیدا نشد.');
    const key = 'lines.' + index + '.paid';
    const delta = reverse ? -row.amount : row.amount;
    changes[key] = (changes[key] ?? line.paid) + delta;
    if (changes[key] < 0 || changes[key] > line.total) throw new RangeError('مانده ردیف تغییر کرده است.');
    paid += delta;
  }
  if (paid < 0 || paid > bill.total) throw new RangeError('مانده قبض معتبر نیست.');
  return { $set: { ...changes, paid, status: paid === bill.total ? 'paid' : paid ? 'partial' : 'issued' },
    $inc: { __v: 1 }, $push: { paymentOperations: operationId } };
}
