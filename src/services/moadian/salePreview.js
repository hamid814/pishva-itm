import { normalizeDigits } from '../../utils/normalize.js';
import { makeTaxId } from './taxId.js';
import { InputError, draftFromBill } from './drafts.js';

// RC_IITP.IS v7.9 pp. 34, 45–48, 70–78, 97. Type 1, original ordinary sale only.
const methodCodes = { pos: 4, gateway: 5, transfer: 7, cheque: 1 };
const digits = s => typeof s === 'string' ? normalizeDigits(s).trim() : '';
const check = (ok, message) => { if (!ok) throw new InputError(message); };
const money = n => Number.isSafeInteger(n) && n >= 0;
const share = (n, part, total) => Number((BigInt(n) * BigInt(part) + BigInt(total) / 2n) / BigInt(total));

function amountMatches(quantity, rate, amount) {
  if (quantity >= 1e18) return false;
  const fixed = quantity.toFixed(8);
  if (Number(fixed) !== quantity) return false;
  return (BigInt(fixed.replace('.', '')) * BigInt(rate) + 50000000n) / 100000000n === BigInt(amount);
}

function parties(seller, buyer, input) {
  const tins = digits(seller.economicCode);
  check(/^\d{11}$/.test(tins), 'شماره اقتصادی ۱۱ رقمی شرکت را در تنظیمات ثبت کنید.');
  const tinb = digits(input.tinb);
  if (buyer.naturalOrLegal === 'legal') {
    check(/^\d{11}$/.test(tinb), 'شماره اقتصادی ۱۱ رقمی خریدار حقوقی لازم است.');
    return { tins, tob: 2, tinb };
  }
  check(buyer.naturalOrLegal === 'natural', 'نوع خریدار پشتیبانی نمی‌شود.');
  if (tinb) {
    check(/^\d{14}$/.test(tinb), 'شماره اقتصادی شخص حقیقی باید ۱۴ رقم باشد.');
    return { tins, tob: 1, tinb };
  }
  const bpc = digits(input.bpc);
  const bid = digits(buyer.nationalId);
  check(/^\d{10}$/.test(bpc) && /^\d{10}$/.test(bid), 'برای خریدار حقیقی شماره اقتصادی یا کد ملی و کد پستی لازم است.');
  return { tins, tob: 1, bid, bpc };
}

function paymentRows(records, bill, warnings) {
  const rows = [];
  for (const p of records) {
    const linked = p.allocations.filter(a => String(a.bill) === String(bill._id));
    if (!linked.length) continue;
    check(p.status === 'approved' && !p.operation && String(p.contractor) === String(bill.contractor),
      'وضعیت تخصیص پرداخت را بررسی کنید.');
    check(Object.hasOwn(methodCodes, p.method), 'روش پرداخت ناشناخته است.');
    if (p.method === 'cheque') {
      check(p.cheques?.length && p.cheques.every(c => c.status === 'cleared'),
        'پیش‌نمایش برای چک وصول‌نشده یا برگشتی نیازمند بررسی جداگانه است.');
    }
    const pv = linked.reduce((sum, a) => sum + a.amount, 0);
    check(linked.every(a => money(a.amount)) && money(pv) && pv > 0 && pv <= p.amount, 'مبلغ تخصیص معتبر نیست.');
    const trn = digits(p.tracking);
    const row = { pmt: methodCodes[p.method], pv };
    if (/^\d{1,14}$/.test(trn)) row.trn = trn;
    else warnings.add('شماره پیگیری نامعتبر یا خالی در خروجی درج نشد.');
    rows.push(row);
  }
  return rows;
}

export function previewSale({ draft, bill, products = [], seller, buyer, records, input, memory, serial, now }) {
  check(draft && draft.status === 'draft' && !draft.sentViaSepidar, 'پیش‌نویس مجاز نیست یا از سپیدار ارسال شده است.');
  const manual = draft.source === 'manual';
  const { subtotal, tax, total } = draft;
  const warnings = new Set();
  check(digits(seller?.nationalId) === draft.companyId, 'شرکت تغییر کرده است.');
  if (!manual) {
    check(bill && ['issued','partial','paid'].includes(bill.status) && !bill.settlementOf && !bill.settledBy &&
      String(draft.bill) === String(bill._id) && String(draft.contractor) === String(bill.contractor) &&
      buyer && String(buyer._id) === String(draft.contractor) && buyer.nationalId === draft.buyerId &&
      (!draft.naturalOrLegal || draft.naturalOrLegal === buyer.naturalOrLegal) &&
      total === bill.total && tax === bill.tax && subtotal === bill.subtotal, 'خریدار یا وضعیت قبض تغییر کرده است.');
  }
  const charge = !manual && bill.lines?.some(line => line.charge);
  if (charge || draft.lines.some(line => line.chargeExempt)) {
    check(charge, 'قبض شارژ قابل تطبیق نیست.');
    const fresh = draftFromBill(bill, products);
    check(fresh.lines.length === draft.lines.length && fresh.lines.every((row, i) =>
      Object.keys(row).every(key => key === 'service'
        ? String(row.service) === String(draft.lines[i].service) : row[key] === draft.lines[i][key])),
    'ردیف شارژ یا نگاشت مالیاتی آن تغییر کرده است.');
    check(fresh.lines.every(row => row.chargeExempt), 'معافیت شارژ را تأیید کنید.');
  }
  const paid = manual ? draft.paid : bill.paid;
  check([subtotal, tax, total, paid].every(money) && subtotal > 0 && subtotal + tax === total && paid <= total,
    'جمع پیش‌نویس معتبر نیست.');
  const identity = manual ? parties(seller, {naturalOrLegal:draft.naturalOrLegal,nationalId:draft.buyerId}, draft)
    : parties(seller,buyer,input.tinb === undefined && input.bpc === undefined ? draft : input);
  const payments = manual ? (paid ? [{ pmt:draft.pmt, pv:paid, ...(draft.trn && {trn:draft.trn}) }] : [])
    : paymentRows(records,bill,warnings);
  check(payments.reduce((s,p) => s + p.pv, 0) === paid, 'مبالغ تخصیص‌یافته با پرداخت ثبت‌شده برابر نیست.');
  const setm = manual ? draft.setm : input.setm;
  check(setm === (paid === 0 ? 2 : paid === total ? 1 : 3),'روش تسویه با مبلغ دریافتی سازگار نیست.');
  const cap = share(subtotal, paid, total);
  if (setm === 3) check(cap > 0 && cap < subtotal, 'سهم نقدی و نسیه باید هر دو مثبت باشند.');
  const body = draft.lines.map(l => {
    check([l.amount, l.tax, l.total, l.basisPoints].every(money) && (charge || money(l.rate)) && l.basisPoints <= 10000 &&
      l.amount + l.tax === l.total && Number.isFinite(l.quantity) && l.quantity > 0 &&
      /^\d{13}$/.test(l.sstid) && (!l.mu || /^\d{1,8}$/.test(l.mu)), 'اطلاعات ردیف ناقص است.');
    const gross = manual || charge ? l.gross : l.amount;
    const discount = manual || charge ? l.discount : 0;
    check(money(gross) && money(discount) && gross - discount === l.amount &&
      (charge || amountMatches(l.quantity, l.rate, gross)), 'تعداد و بهای واحد با مبلغ ردیف سازگار نیست · ' + l.title);
    const diff = Math.abs(share(l.amount, l.basisPoints, 10000) - l.tax);
    check(!diff || (l.rounding && diff === 1), 'مالیات ردیف نیازمند بررسی است · ' + l.title);
    if (diff) warnings.add('اختلاف گرد کردن مالیات آبونمان به بررسی نیاز دارد.');
    // Older bill drafts may have the unit label but no mapped tax unit.
    const mu = l.mu || (!manual && /^متر[\s\u200c]*مکعب$/u.test(String(l.unit).trim()) ? '1647' : '');
    return { sstid: l.sstid, sstt: l.title, ...(mu && { mu }), am: l.quantity, fee: l.rate,
      prdis: gross, dis: discount, adis: l.amount, vra: l.basisPoints / 100, vam: l.tax,
      ...(setm === 3 && { cop: share(l.total, cap, subtotal), vop: share(l.tax, cap, subtotal) }),
      tsstam: l.total };
  });
  const sum = key => body.reduce((n, l) => n + l[key], 0);
  check(sum('adis') === subtotal && sum('vam') === tax && sum('tsstam') === total, 'جمع ردیف‌ها با سرآمد مغایرت دارد.');
  if (setm === 3 && sum('cop') !== paid) warnings.add('گرد کردن سهم نقدی با مبلغ دریافتی اختلاف دارد.');
  const header = { ...makeTaxId(memory, now, serial), inty: 1, inp: 1, ins: 1, ...identity,
    tprdis: sum('prdis'), tdis: sum('dis'), tadis: subtotal, tvam: tax, todam: 0, tbill: total, setm,
    ...(setm === 3 && { cap, insp: subtotal - cap, tvop: sum('vop') }) };
  return { preview: true, invoice: { header, body, payments }, warnings: [...warnings] };
}
