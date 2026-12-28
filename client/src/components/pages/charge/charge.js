import moment from 'moment-jalaali';

export const canIssue = (permissions = []) =>
  ['bills.read', 'bills.create', 'charge.billing.create'].every(p => permissions.includes(p));
export const methodName = { monthly: 'ماه‌شمار', daily: 'روزشمار' };
export const statusName = { draft: 'پیش‌نویس', issuing: 'در حال صدور', partial: 'صدور ناقص', completed: 'تکمیل‌شده' };
export const fmt = n => n == null ? '—' : n.toLocaleString('fa-IR', { maximumFractionDigits: 6 });
export const latin = value => String(value).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
  .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
export const lastDay = end => moment.utc(end, 'jYYYY-jMM-jDD', true).subtract(1, 'day').format('jYYYY-jMM-jDD');
export const period = row => row.start + ' تا ' + lastDay(row.end);
export const requestId = () => Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');

export function selectRows(current, rows, checked) {
  const next = { ...current };
  for (const row of rows) {
    if (checked) next[row._id] = row;
    else delete next[row._id];
  }
  return next;
}

export function lineTotals(lines, values) {
  const amounts = lines.map((l, i) => {
    const raw = latin(values?.[i] ?? l.discount ?? 0).trim() || '0';
    const n = Number(raw);
    return /^\d+$/.test(raw) && Number.isSafeInteger(n) && n <= l.amount ? n : NaN;
  });
  const total = lines.reduce((sum, l, i) => sum + l.amount - amounts[i], 0);
  return { amounts, total, valid: Number.isSafeInteger(total) && total > 0 };
}
