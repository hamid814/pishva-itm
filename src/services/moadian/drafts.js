import { normalizeDigits } from '../../utils/normalize.js';

export class InputError extends Error {}
function requireValue(ok, message) {
  if (!ok) throw new InputError(message);
}
function digits(value) {
  return typeof value === 'string' ? normalizeDigits(value).trim() : '';
}

// RC_IITP.IS V7.9, PDF pages 50, 52 and 61. Preserve leading zeros.
export function mapping(input) {
  const sstid = digits(input?.sstid);
  const mu = digits(input?.mu);
  const rate = digits(input?.rate).replace('٫', '.');
  requireValue(/^\d{13}$/.test(sstid), 'شناسه کالا یا خدمت باید ۱۳ رقم باشد.');
  requireValue(/^\d{0,8}$/.test(mu), 'کد واحد حداکثر ۸ رقم است.');
  requireValue(/^\d{1,3}(\.\d{1,2})?$/.test(rate) && Number(rate) <= 100, 'نرخ را بین صفر و صد با حداکثر دو رقم اعشار وارد کنید.');
  requireValue(typeof input.active === 'boolean', 'وضعیت نامعتبر است.');
  return { sstid, mu, basisPoints: Math.round(Number(rate) * 100), active: input.active };
}

export function draftFromBill(bill, products) {
  requireValue(bill && ['issued','paid','partial'].includes(bill.status) &&
    !bill.settlementOf && !bill.settledBy && bill.lines?.length, 'قبض صادرشده و بدون تسویه اصلاحی لازم است.');
  const byService = new Map(products.filter(p => p.active).map(p => [String(p.service), p]));
  const lines = [];
  let net = 0n, tax = 0n;
  for (const row of bill.lines) {
    const title = row.serviceTitle;
    requireValue(!row.deduction && !row.deductedTax, 'کسورات قبض نیازمند بررسی جداگانه است.');
    requireValue([row.amount, row.tax, row.rate, row.total].every(v => Number.isSafeInteger(v) && v >= 0)
      && row.amount + row.tax === row.total, 'مبالغ نامعتبر در ' + title);
    if (!row.total) continue;
    const p = byService.get(String(row.service));
    requireValue(p, 'تنظیمات مالیاتی فعال یافت نشد · ' + title);
    requireValue(Number.isFinite(row.quantity) && row.quantity > 0, 'مقدار نامعتبر · ' + title);
    const expected = (BigInt(row.amount) * BigInt(p.basisPoints) + 5000n) / 10000n;
    const delta = expected - BigInt(row.tax);
    // Bill allocates the combined water rounding remainder to the fixed fee.
    const rounding = row.water && row.serviceCode === 'water-fee' && p.basisPoints > 0 &&
      (delta === 1n || delta === -1n);
    requireValue((!row.water || Math.round(row.water.vatRate * 100) === p.basisPoints) &&
      (delta === 0n || rounding), 'نرخ یا مبلغ مالیات با قبض تطابق ندارد · ' + title);
    lines.push({ title, unit: row.unit, service: row.service, sstid: p.sstid, mu: p.mu,
      basisPoints: p.basisPoints, quantity: row.quantity, rate: row.rate,
      amount: row.amount, tax: row.tax, total: row.total, rounding: !!rounding });
    net += BigInt(row.amount);
    tax += BigInt(row.tax);
  }
  requireValue(lines.length && Number.isSafeInteger(bill.total) && Number(net) === bill.subtotal &&
    Number(tax) === bill.tax && Number(net + tax) === bill.total, 'جمع قبض قابل تأیید نیست.');
  return { bill: bill._id, number: bill.number, issuedOn: bill.issuedOn, lines,
    subtotal: bill.subtotal, tax: bill.tax, total: bill.total };
}
