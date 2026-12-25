import { createHash } from 'node:crypto';
import { InputError } from './drafts.js';

// Bind approval to the reviewed invoice, including its serial and fiscal day.
// Only the exact millisecond is replaced with the server clock during allocation.
export function reviewId(id, result) {
  const {header,body,payments} = result.invoice;
  return createHash('sha256').update(JSON.stringify([String(id),{...header,indatim:0},body,payments])).digest('hex');
}

export function requireApproval(input, id, result) {
  if (input?.confirm !== true || input.simulation || result.warnings.length ||
      input.review !== reviewId(id,result)) {
    throw new InputError('شماره یا اطلاعات تغییر کرده یا هشدار حل‌نشده وجود دارد. دوباره پیش‌نمایش بگیرید.');
  }
}
