import { normalizeDigits } from '../../utils/normalize.js';
import { isValidLegalId } from '../../utils/iranianId.js';

import { mapping } from './drafts.js';

export const sampleCode = 'local-water-contract';

export function sampleDatabase(env) {
  const uri = env.MONGO_URI || env.MONGODB_URI || '';
  if (env.NODE_ENV !== 'development' ||
      !/^mongodb:\/\/(?:localhost|127\.0\.0\.1)(?::\d{1,5})?\/[\w-]+-(?:dev|test)(?:\?replicaSet=[\w.-]+)?$/.test(uri))
    throw Error('فقط دیتابیس محلی development با پسوند -dev یا -test مجاز است.');
  return uri;
}

export function sampleBuyer(input) {
  const value = field => typeof input?.[field] === 'string' ? normalizeDigits(input[field]).trim() : '';
  const nationalId = value('nationalId');
  const landline = value('landline');
  const postalCode = value('postalCode');
  const contractNumber = Number(input?.contractNumber);
  const name = value('name'), address = value('address');
  if (!isValidLegalId(nationalId) || !/^\d{10}$/.test(postalCode) || !/^0\d{10}$/.test(landline)
      || !Number.isSafeInteger(contractNumber) || contractNumber < 1 || !name || !address)
    throw Error('مشخصات شرکت، قرارداد، شناسه ملی، تلفن ثابت یا کد پستی نامعتبر است.');
  const mobile = value('mobile');
  const area = Number(normalizeDigits(input.area).trim().replace('٫','.'));
  if (!/^09\d{9}$/.test(mobile) || !Number.isFinite(area) || area < 0.01)
    throw Error('موبایل یا مساحت نامعتبر است.');
  return {
    user:{name,economicCode:nationalId,title:'شرکت',nationalId,postalCode,phoneNumber:mobile,
      naturalOrLegal:'legal',role:'contractor',isActive:false,isFirstLogin:true},
    contract:{contractNumber,area,address,landline},
    number:'TEST-W-' + contractNumber,
  };
}

export function waterCharge(input) {
  const product = mapping({sstid:input.sstid,mu:input.mu ?? '',rate:String(input.vat),active:true});
  const qty = normalizeDigits(input.quantity).trim().replace('٫','.');
  if (!/^\d{1,10}(\.\d{1,8})?$/.test(qty) || Number(qty)<=0 ||
      !Number.isSafeInteger(input.rate) || input.rate<=0) throw Error('مصرف یا نرخ ریالی معتبر نیست.');
  const [whole,fraction=''] = qty.split('.');
  const units = BigInt(whole+fraction.padEnd(8,'0'));
  const quantity = Number(qty);
  if (BigInt(quantity.toFixed(8).replace('.','')) !== units) throw Error('دقت مقدار مصرف معتبر نیست.');
  const amount = (units * BigInt(input.rate) + 50000000n) / 100000000n;
  const tax = (amount * BigInt(product.basisPoints)+5000n) / 10000n;
  if (amount <= 0n || amount + tax > BigInt(Number.MAX_SAFE_INTEGER) || input.base !== Number(amount))
    throw Error('حاصل مصرف در نرخ با مبلغ پایه به ریال برابر نیست.');
  return {product, line:{quantity,rate:input.rate,amount:Number(amount),tax:Number(tax)},total:Number(amount+tax)};
}
