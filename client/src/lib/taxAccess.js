import { isSuperuser } from './isSuperuser';

export function taxAccess(user) {
  const admin = !!isSuperuser(user);
  const grant = action => admin || !!user?.permissions?.includes('tax.' + action);
  const read = grant('read');
  return { admin, read, create: read && grant('create'), update: read && grant('update'),
    products: read && grant('products'), batch: read && grant('batch') };
}

export function taxTabs(access) {
  if (!access.read) return [];
  return [
    ['داشبورد', '/moadian'], ['صورتحساب‌ها', '/moadian/invoices'],
    ...(access.batch ? [['کارتابل ارسال', '/moadian/queue']] : []),
    ['کالا و خدمات', '/moadian/products'], ['سوابق ارسال', '/moadian/history'],
    ...(access.admin ? [['تنظیمات اتصال', '/moadian/settings']] : []),
  ];
}

const errors = {
  '012802': 'روش تسویه معتبر نیست. روش انتخابی و مبالغ پرداخت را بررسی کنید.',
  RECEIPT_MISMATCH: 'رسید با شناسه درخواست مطابقت ندارد. ابتدا استعلام بگیرید.',
  SEND_UNCONFIRMED: 'دریافت رسید تأیید نشد. پیش از هر اقدام با شناسه درخواست استعلام بگیرید.',
  INQUIRY_UNCONFIRMED: 'پاسخ استعلام دریافت نشد. اتصال را بررسی کنید.',
  NO_UNIQUE_MATCH: 'پاسخ یکتا برای این حافظه و درخواست پیدا نشد.',
  NOT_FOUND: 'در بازه استعلام سندی پیدا نشد.',
  TIMEOUT: 'زمان پاسخ‌گویی به پایان رسید. وضعیت را دوباره بررسی کنید.',
  INVALID_RESULT: 'پاسخ با وضعیت مورد انتظار سازگار نیست.',
  FAILED: 'صورتحساب رد شد. جزئیات خطا را در کارپوشه بررسی کنید.',
};
export const taxError = code => !code ? '' : Object.hasOwn(errors,code) ? errors[code] :
  'شرح این کد در نیما موجود نیست. کد را در کارپوشه بررسی کنید.';
