import { calculateLine } from './manual.js';
import { InputError } from './drafts.js';
import { normalizeDigits } from '../../utils/normalize.js';

function requireInput(ok, message) {
  if (!ok) throw new InputError(message);
}

// Internal proposal only. No fiscal reference or settlement is inferred from a local draft.
export function adjustment(source, input) {
  const { kind, rows, reason } = input ?? {};
  requireInput(['correct','cancel','return'].includes(kind), 'نوع سند معتبر نیست.');
  requireInput(typeof reason === 'string' && reason.trim() && reason.length <= 500, 'علت را در حداکثر ۵۰۰ حرف بنویسید.');
  const result = { kind, reason:reason.trim(), lines:[], subtotal:0, tax:0, total:0 };
  if (kind === 'cancel') return result;
  requireInput(Array.isArray(rows) && rows.length === source.lines.length, 'ردیف‌ها با سند مبنا تطابق ندارند.');
  let changed = false;
  source.lines.forEach((old, i) => {
    const row = rows[i];
    const quantity = normalizeDigits(row?.quantity).trim().replace('٫','.');
    const returning = kind === 'return';
    if (returning && /^0+(\.0{1,8})?$/.test(quantity)) { changed = true; return; }
    const calc = (q, original = false) => calculateLine({ quantity:q,
      rate:original || returning ? String(old.rate) : row?.rate,
      discount:String(old.discount ?? 0) }, old.basisPoints, 'ردیف ' + (i+1) + ' · ');
    const updated = calc(quantity);
    requireInput(!returning || updated.quantity <= old.quantity, 'مقدار باقی‌مانده از مقدار اولیه بیشتر است.');
    const modified = updated.quantity !== old.quantity || updated.rate !== old.rate;
    if (modified) {
      requireInput(!old.rounding && !(returning && old.discount) &&
        calc(String(old.quantity), true).gross === old.amount + (old.discount ?? 0),
        'این ردیف نیاز به بررسی تخفیف یا گرد کردن مبلغ دارد.');
      changed = true;
    }
    const values = modified ? updated : old;
    const { quantity:qty, rate, amount, tax, total } = values;
    result.lines.push({ index:i, quantity:qty, rate, amount, tax, total });
    result.subtotal += amount;
    result.tax += tax;
    result.total += total;
  });
  requireInput(changed, 'هیچ تغییری نسبت به سند مبنا ثبت نشده است.');
  requireInput(result.lines.length, 'برای حذف تمام ردیف‌ها ابطال را انتخاب کنید.');
  requireInput(Number.isSafeInteger(result.total), 'جمع سند خارج از محدوده است.');
  return result;
}
