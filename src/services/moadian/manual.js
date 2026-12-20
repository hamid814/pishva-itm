import { normalizeDigits } from '../../utils/normalize.js';
import { isValidNaturalId, isValidLegalId } from '../../utils/iranianId.js';
import { InputError, mapping } from './drafts.js';

function check(ok, message) { if (!ok) throw new InputError(message); }
const str = v => typeof v === 'string' ? v.trim() : '';
const digits = v => normalizeDigits(str(v));
function rial(value, message) {
  const d = digits(value);
  check(/^\d{1,16}$/.test(d) && Number.isSafeInteger(Number(d)), message);
  return Number(d);
}

function line(item, index, catalog) {
  const msg = 'ردیف ' + (index + 1) + ' · ';
  check(item && typeof item === 'object', msg + 'ردیف نامعتبر است.');
  const stored = item.service ? catalog.get(item.service) : null;
  check(!item.service || stored, msg + 'خدمت یا نگاشت مالیاتی غیرفعال است.');
  const title = str(stored ? stored.title : item.title);
  const unit = str(stored ? stored.unit : item.unit);
  check(title && title.length <= 120 && unit && unit.length <= 40, msg + 'شرح و واحد را بررسی کنید.');
  const { sstid, mu, basisPoints } = stored || mapping({ sstid:item.sstid, mu:item.mu, rate:item.vat, active:true });
  return { ...(stored && {service:item.service}), title, unit, sstid, mu:mu||'', basisPoints,
    ...calculateLine(item, basisPoints, msg) };
}

export function calculateLine(item, basisPoints, msg) {
  const decimal = digits(item.quantity).replace('٫','.');
  check(/^\d{1,16}(\.\d{1,8})?$/.test(decimal), msg + 'مقدار باید حداکثر هشت رقم اعشار داشته باشد.');
  const quantity = Number(decimal);
  const [whole, fraction=''] = decimal.split('.');
  const scaled = BigInt(whole + fraction.padEnd(8,'0'));
  check(quantity>0 && BigInt(quantity.toFixed(8).replace('.','')) === scaled, msg + 'مقدار قابل ثبت نیست.');
  const rate = rial(item.rate, msg + 'بهای واحد را به ریال وارد کنید.');
  const gross = Number((scaled * BigInt(rate) + 50000000n) / 100000000n);
  const discount = rial(item.discount ?? '0', msg + 'تخفیف معتبر نیست.');
  check(Number.isSafeInteger(gross) && gross > discount, msg + 'مبلغ باید مثبت و از تخفیف بیشتر باشد.');
  const amount = gross - discount;
  const tax = Number((BigInt(amount) * BigInt(basisPoints) + 5000n) / 10000n);
  return { quantity, rate, gross, discount, amount, tax, total:amount+tax };
}

export function manualDraft(input, catalog = new Map()) {
  const number = digits(input.number).toUpperCase();
  check(/^[A-Z0-9][A-Z0-9-]{0,29}$/.test(number), 'شماره داخلی را با حروف انگلیسی، رقم یا خط تیره وارد کنید.');
  const buyer = str(input.buyer);
  const buyerId = digits(input.buyerId);
  const naturalOrLegal = input.naturalOrLegal;
  const tinb = digits(input.tinb), bpc = digits(input.bpc);
  check(buyer && buyer.length <= 150, 'نام خریدار را وارد کنید.');
  if (naturalOrLegal === 'legal') {
    check(isValidLegalId(buyerId) && /^\d{11}$/.test(tinb), 'شناسه ملی معتبر و شماره اقتصادی ۱۱ رقمی خریدار حقوقی لازم است.');
  } else {
    check(naturalOrLegal === 'natural' && isValidNaturalId(buyerId), 'کد ملی شخص حقیقی معتبر نیست.');
    check(tinb ? /^\d{14}$/.test(tinb) : !!bpc, 'شماره اقتصادی ۱۴ رقمی یا کد پستی خریدار حقیقی را وارد کنید.');
  }
  check(!bpc || /^\d{10}$/.test(bpc), 'کد پستی باید ده رقمی باشد.');
  check(Array.isArray(input.lines) && input.lines.length>0 && input.lines.length<=100, 'یک تا صد ردیف لازم است.');
  const lines = input.lines.map((l,i)=>line(l,i,catalog));
  const sum = name => lines.reduce((v,l)=>v+l[name],0);
  const subtotal = sum('amount'), tax = sum('tax'), total = subtotal + tax;
  check(Number.isSafeInteger(total) && Number.isSafeInteger(sum('gross')), 'مبلغ از محدوده مجاز خارج است.');
  const setm = input.setm;
  check([1,2,3].includes(setm),'روش تسویه را مشخص کنید.');
  const paid = setm===1 ? total : setm===2 ? 0 : rial(input.paid,'مبلغ دریافت‌شده معتبر نیست.');
  const cap = Number((BigInt(subtotal)*BigInt(paid)+BigInt(total)/2n)/BigInt(total));
  check(setm!==3 || (cap>0 && cap<subtotal), 'سهم نقد و نسیه باید هر دو مثبت باشند.');
  const trn = paid ? digits(input.trn) : '';
  check(!paid || ([3,4,5,6,7,8].includes(input.pmt) && /^\d{0,14}$/.test(trn)), 'روش دریافت یا شماره پیگیری را بررسی کنید.');
  check(typeof input.sentViaSepidar === 'boolean','وضعیت سپیدار نامعتبر است.');
  return { source:'manual', number:'M-'+number, issuedOn:digits(input.issuedOn).replaceAll('/','-'),
    buyer, buyerId, naturalOrLegal, tinb, bpc, setm, paid, ...(paid && {pmt:input.pmt,trn}),
    lines, subtotal, tax, total, sentViaSepidar:input.sentViaSepidar };
}
