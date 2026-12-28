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

export function chargeMapping(values, confirmed) {
  if (values.active) requireValue(confirmed === true && values.basisPoints === 0 && values.mu,
    'کد واحد و نرخ صفر را وارد و معافیت خدمت شارژ را تأیید کنید.');
  return { ...values, chargeExempt: values.active && confirmed === true };
}

// Do not round a prorated rate or change the land area to force a tax match.
export function checkChargePrice(row) {
  const ratio = row.charge?.effectiveUnitRate;
  // RC_IITP.IS V7.9 pp. 53–54, 58. Compare the actual JSON
  // decimal with the snapshot fraction, without rounding the unit rate.
  const price = String(row.rate);
  const decimal = price.includes('e-') && row.rate >= 1e-8 ? row.rate.toFixed(8) : price;
  requireValue(Number.isFinite(row.rate) && row.rate > 0 && Number(decimal) === row.rate &&
    /^\d{1,18}(?:\.\d{1,8})?$/.test(decimal) && /^[1-9]\d*$/.test(ratio?.denominator) &&
    /^[1-9]\d*$/.test(ratio.numerator), 'نرخ شارژ باید مثبت و حداکثر دارای ۸ رقم اعشار باشد.');
  const [whole, fraction = ''] = decimal.split('.');
  const scaled = BigInt(whole + fraction.padEnd(8, '0'));
  requireValue(scaled * BigInt(ratio.denominator) === BigInt(ratio.numerator) * 100000000n,
    'نمایش نرخ شارژ بدون تغییر مقدار دقیق امکان‌پذیر نیست.');
  const quantity = row.quantity;
  requireValue(Number.isFinite(quantity) && quantity > 0 && quantity < 1e18 &&
    Number(quantity.toFixed(2)) === quantity &&
    BigInt(quantity.toFixed(2).replace('.', '')) * scaled === BigInt(row.amount) * 10000000000n,
    'حاصل مقدار و نرخ با ناخالص شارژ یکسان نیست. گرد کردن مالیاتی نیاز به بررسی دارد.');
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
    const charge = !!row.charge;
    const discount = row.discount ?? 0;
    requireValue(Number.isSafeInteger(discount) && discount >= 0 && discount <= row.amount &&
      (charge || !discount), 'تخفیف ردیف معتبر نیست.');
    const amount = row.amount - discount;
    requireValue((charge ? [row.amount, row.tax, row.total] : [row.amount, row.tax, row.rate, row.total]).every(v => Number.isSafeInteger(v) && v >= 0)
      && amount + row.tax === row.total, 'مبالغ نامعتبر در ' + title);
    if (!row.total && !row.amount) continue;
    if (charge) checkChargePrice(row);
    requireValue(row.total > 0, 'ردیف با تخفیف کامل نیاز به بررسی مالیاتی دارد.');
    const p = byService.get(String(row.service));
    requireValue(p, 'تنظیمات مالیاتی فعال یافت نشد · ' + title);
    requireValue(Number.isFinite(row.quantity) && row.quantity > 0, 'مقدار نامعتبر · ' + title);
    if (charge) {
      requireValue(row.charge.vatExempt === true && row.charge.hasLevies === false && row.tax === 0 &&
        p.chargeExempt === true && p.basisPoints === 0 && /^\d{13}$/.test(p.sstid) && /^\d{1,8}$/.test(p.mu),
        'نگاشت شناسه، واحد و معافیت شارژ تأیید نشده است · ' + title);
    }
    const expected = (BigInt(amount) * BigInt(p.basisPoints) + 5000n) / 10000n;
    const delta = expected - BigInt(row.tax);
    // Bill allocates the combined water rounding remainder to the fixed fee.
    const rounding = row.water && row.serviceCode === 'water-fee' && p.basisPoints > 0 &&
      (delta === 1n || delta === -1n);
    requireValue((!row.water || Math.round(row.water.vatRate * 100) === p.basisPoints) &&
      (delta === 0n || rounding), 'نرخ یا مبلغ مالیات با قبض تطابق ندارد · ' + title);
    lines.push({ title, unit: row.unit, service: row.service, sstid: p.sstid, mu: p.mu,
      basisPoints: p.basisPoints, quantity: row.quantity, rate: row.rate,
      ...(charge && { chargeExempt: true, gross: row.amount, discount }),
      amount, tax: row.tax, total: row.total, rounding: !!rounding });
    net += BigInt(amount);
    tax += BigInt(row.tax);
  }
  requireValue(lines.length && Number.isSafeInteger(bill.total) && Number(net) === bill.subtotal &&
    Number(tax) === bill.tax && Number(net + tax) === bill.total, 'جمع قبض قابل تأیید نیست.');
  return { bill: bill._id, number: bill.number, issuedOn: bill.issuedOn, lines,
    subtotal: bill.subtotal, tax: bill.tax, total: bill.total };
}
