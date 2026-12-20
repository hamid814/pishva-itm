import { normalizeDigits } from '../../utils/normalize.js';
import { makeTaxId } from './taxId.js';
import { InputError } from './drafts.js';
import { adjustment } from './adjustment.js';

export function fiscalNumber(value, memory, now = Date.now()) {
  const id = typeof value === 'string' ? normalizeDigits(value).trim().toUpperCase() : '';
  if (!memory || id.slice(0,6) !== memory || !/^[A-Z0-9]{6}[A-F0-9]{15}[0-9]$/.test(id))
    throw new InputError('شماره مالیاتی ۲۲ کاراکتری باید با حافظه فعال شرکت مطابقت داشته باشد.');
  const at = parseInt(id.slice(6,11),16) * 86400000;
  const serial = parseInt(id.slice(11,21),16);
  try {
    if (at <= now && makeTaxId(memory,at,serial).taxid === id) return id;
  } catch (error) { if (!(error instanceof RangeError)) throw error; }
  throw new InputError('تاریخ، سریال یا رقم کنترلی شماره مالیاتی معتبر نیست.');
}

export function prepareAdjustment(source, head, body) {
  if (head?.kind === 'cancel') throw new InputError('زنجیره با ابطال بسته شده است.');
  if ((body?.parent ?? '') !== (head?.taxid ?? '')) throw new InputError('مرجع تغییر کرده است. سند را دوباره باز کنید.');
  const lines = head ? head.lines.map(row=>({...source.lines[row.index], ...row})) : source.lines;
  const result = adjustment({lines},body);
  if (head) {
    for (const row of result.lines) row.index = head.lines[row.index].index;
    result.irtaxid = head.taxid;
    result.ins = {correct:2,cancel:3,return:4}[result.kind];
  }
  return result;
}

export function referenceEntry(source, head, last, body, memory) {
  if (body?.confirmed !== true || body.revision !== (last?.revision ?? 0))
    throw new InputError('وضعیت یا نسخه سند را دوباره بررسی کنید.');
  const taxid = fiscalNumber(body.taxid,memory);
  if (!head) {
    if (body.parent !== '') throw new InputError('مرجع اولیه نامعتبر است.');
    const lines = source.lines.map(({quantity,rate,amount,tax,total},index)=>({index,quantity,rate,amount,tax,total}));
    return { taxid, kind:'original', ins:1, reason:'ثبت دستی سند اصلی', lines,
      total:source.total, subtotal:source.subtotal, tax:source.tax };
  }
  if (head.kind === 'cancel' || last?.taxid || !last?.ins || last.irtaxid !== head.taxid ||
      body.parent !== head.taxid || taxid === head.taxid || taxid.slice(6,11) < head.taxid.slice(6,11))
    throw new InputError('نسخه قابل ارجاع نیست یا شماره مالیاتی جدید با مرجع سازگار نیست.');
  const {kind,reason,lines,total,subtotal,tax,ins,irtaxid} = last;
  return {taxid,kind,reason,lines,total,subtotal,tax,ins,irtaxid};
}
