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
  INQUIRY_MISMATCH: 'اطلاعات پاسخ قبلی با سابقه نیما تطبیق داده نشد. دوباره استعلام بگیرید.',
  INQUIRY_UID_MISMATCH: 'شناسه درخواست پاسخ با شناسه ذخیره‌شده متفاوت است یا در پاسخ نیست.',
  INQUIRY_REFERENCE_INVALID: 'شماره پیگیری در استعلام خالی یا با قالب ناشناخته است.',
  INQUIRY_REFERENCE_MISMATCH: 'شماره پیگیری با رسید ذخیره‌شده متفاوت است.',
  INQUIRY_MEMORY_MISMATCH: 'شناسه حافظه در پاسخ خالی یا متفاوت است.',
  RECEIPT_REFERENCE_INVALID: 'رسید شماره پیگیری قابل تشخیص ندارد. با شناسه درخواست استعلام بگیرید.',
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
