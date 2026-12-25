import { rehearseLegacyPacket } from './services/moadian/legacyPacket.js';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import TaxProfile from './models/TaxProfile.js';
import SystemSettings from './models/SystemSettings.js';
import Bill from './models/Bill.js';
import User from './models/User.js';
import { TaxInvoice } from './models/TaxDocuments.js';
import { activeCredentials } from './services/moadian/credentialStore.js';
import { sampleDatabase, sampleCode } from './services/moadian/sampleBill.js';
import { previewSale } from './services/moadian/salePreview.js';
import { localKeyCheck } from './services/moadian/localKeyCheck.js';
import { normalizeDigits } from './utils/normalize.js';

dotenv.config({path:'./config/config.env'});
let stage = 'تنظیمات پایگاه محلی development با پسوند -dev یا -test';
try {
  await mongoose.connect(sampleDatabase(process.env),{autoIndex:false,autoCreate:false,
    directConnection:true,serverSelectionTimeoutMS:5000});
  stage = 'تنظیمات شرکت و حافظه مالیاتی';
  const seller = (await SystemSettings.findById('system').lean())?.company;
  const companyId = normalizeDigits(seller?.nationalId).trim();
  const memory = (await TaxProfile.findById(companyId).lean())?.memoryId;
  if (!memory) throw Error();
  stage = 'قبض نمونه پرداخت‌نشده و پیش‌نویس ذخیره‌شده بدون تخصیص سریال';
  const number = process.argv[2];
  if (!/^TEST-W-[1-9]\d*$/.test(number || '')) throw Error();
  const bill = await Bill.findOne({number}).lean();
  if (!bill || bill.paid!==0 || bill.lines.length!==1 || bill.lines[0].serviceCode!==sampleCode) throw Error();
  const draft = await TaxInvoice.findOne({companyId,bill:bill._id}).lean();
  if (!draft || draft.allocation) throw Error();
  const buyer = await User.findById(bill.contractor).lean();
  stage = 'پیش‌نمایش فروش نسیه';
  const {invoice} = previewSale({draft,bill,buyer,seller,records:[],input:{setm:2,tinb:buyer.economicCode},
    memory,serial:1,now:Date.now()});
  stage = 'باز کردن کلید فعال نسخه ۱';
  const {status,keys} = await activeCredentials(companyId,memory);
  if (status.locked || status.version!=='v1' || !keys.privateKey) throw Error();
  if (process.argv[3] === '--packet') {
    stage = 'ساخت و بررسی بسته نسخه ۱ با کلید سازمان';
    const result = await rehearseLegacyPacket(invoice,keys);
    console.log(result.type, '| حجم داده رمز‌شده به بایت', result.bytes);
    console.log('امضای صورتحساب و درخواست محلی تأیید شد. توکن آزمایشی است.');
  } else {
    stage = 'امضا، دریافت کلید عمومی سازمان و رمزگذاری محلی';
    await localKeyCheck(invoice,keys);
    console.log('امضا و بررسی امضا موفق بود. رمزگذاری محلی با کلید عمومی سازمان موفق بود.');
  }
  console.log('سریال ۱ فقط نمونه است. هیچ سندی ذخیره یا ارسال نشد.');
} catch (error) {
  console.error('آزمون ناموفق در مرحله', stage, error.http ? 'HTTP ' + error.http : '');
  process.exitCode = 1;
} finally { await mongoose.disconnect(); }
