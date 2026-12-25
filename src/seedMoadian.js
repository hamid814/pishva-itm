import { createInterface } from 'node:readline/promises';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import User from './models/User.js';
import Role from './models/Role.js';
import Contract from './models/Contract.js';
import Bill from './models/Bill.js';
import Service from './models/Service.js';
import SystemSettings from './models/SystemSettings.js';
import { createAccount } from './utils/contracts.js';
import { getTodayJalali } from './utils/date.js';
import { normalizeDigits } from './utils/normalize.js';
import { TaxProduct } from './models/TaxDocuments.js';
import { sampleBuyer, sampleCode, sampleDatabase, waterCharge } from './services/moadian/sampleBill.js';
import { draftFromBill } from './services/moadian/drafts.js';

dotenv.config({ path:'./config/config.env' });

async function seed() {
  const uri = sampleDatabase(process.env);
  const input = JSON.parse(readFileSync('config/moadian-buyer.json','utf8').replace(/^\uFEFF/,''));
  if (!input.mobile || !input.area) {
    const ask = createInterface({input:process.stdin,output:process.stdout});
    try {
      if (!input.mobile) input.mobile = await ask.question('موبایل ۱۱ رقمی طرف قرارداد: ');
      if (!input.area) input.area = await ask.question('مساحت قرارداد به مترمربع: ');
    } finally { ask.close(); }
  }
  const {user,contract,number} = sampleBuyer(input);
  const {product,line,total} = waterCharge(input);
  await mongoose.connect(uri,{directConnection:true,serverSelectionTimeoutMS:5000});
  await Promise.all([Bill.init(),User.init(),Contract.init(),Service.init(),TaxProduct.init()]);
  const role = await Role.findOne({code:'superuser',isActive:true});
  const actor = role && await User.findOne({roles:role._id,isActive:true}).select('_id').lean();
  if (!actor || !await Role.exists({code:'contractor',isActive:true}))
    throw Error('ابتدا seed:roles و seed:superuser را اجرا کنید.');
  const settings = await SystemSettings.findById('system').lean();
  const seller = normalizeDigits(settings?.company?.nationalId).trim();
  if (!/^\d{11}$/.test(seller) || seller === user.nationalId)
    throw Error('شناسه ملی فروشنده را در تنظیمات شرکت بررسی کنید.');
  if (!/^\d{11}$/.test(normalizeDigits(settings.company.economicCode).trim()))
    console.warn('برای پیش‌نمایش، شماره اقتصادی فروشنده را در تنظیمات کامل کنید.');

  let owner = await Contract.findOne({contractNumber:contract.contractNumber}).lean();
  if (owner) {
    const current = await User.findById(owner.user).lean();
    if (!current || current.role !== 'contractor' || current.naturalOrLegal !== 'legal' ||
        current.nationalId !== user.nationalId || current.economicCode !== user.economicCode || current.name !== user.name ||
        current.postalCode !== user.postalCode || current.phoneNumber !== user.phoneNumber ||
        owner.address !== contract.address || owner.landline !== contract.landline || owner.area !== contract.area)
      throw Error('قرارداد موجود با نمونه سازگار نیست. تغییری اعمال نشد.');
  }
  let bill = await Bill.findOne({number}).lean();
  if (bill && (!owner || String(bill.contractor)!==String(owner.user) || bill.total!==total ||
      bill.lines.length!==1 || bill.lines[0].serviceCode!==sampleCode ||
      String(bill.lines[0].sourceId)!==String(owner._id) || bill.status!=='issued' ||
      Object.entries(line).some(([field,val])=>bill.lines[0][field]!==val)))
    throw Error('قبض هم‌شماره وجود دارد یا وضعیت نمونه تغییر کرده است.');
  if (!owner && (await User.exists({$or:[{nationalId:user.nationalId},{phoneNumber:user.phoneNumber}]}) ||
      await User.collection.findOne({contractNumber:contract.contractNumber})))
    throw Error('شناسه ملی، موبایل یا شماره قرارداد قبلاً استفاده شده است.');
  const service = await Service.findOneAndUpdate({code:sampleCode},
    {$setOnInsert:{code:sampleCode,title:'آب‌بها',unit:'مترمکعب',sourceType:'Contract',isActive:true}},
    {upsert:true,new:true,runValidators:true,timestamps:false}).lean();
  if (!service.isActive || service.sourceType!=='Contract' || service.unit!=='مترمکعب' ||
      service.title!=='آب‌بها' || (bill && String(bill.lines[0].service)!==String(service._id)))
    throw Error('خدمت آب‌بهای نمونه با اطلاعات موجود متفاوت است.');
  const mapping = await TaxProduct.findOneAndUpdate({companyId:seller,service:service._id},
    {$setOnInsert:{...product,updatedBy:actor._id}},
    {upsert:true,new:true,runValidators:true,timestamps:false}).lean();
  if (!mapping.active || mapping.sstid!==product.sstid || mapping.basisPoints!==product.basisPoints ||
      (product.mu && mapping.mu!==product.mu))
    throw Error('نگاشت مالیاتی موجود متفاوت است. تغییری در آن داده نشد.');
  if (!bill) {
    if (!owner) {
      const account = await createAccount({...user,password:randomBytes(32).toString('hex')},contract);
      owner = account.contracts[0];
    }
    const today = getTodayJalali();
    const sample = new Bill({number,contractor:owner.user,issuedBy:actor._id,issuedOn:today,dueOn:today,
      status:'issued',description:'قبض دستی آب‌بها برای بررسی محلی مؤدیان ـ بدون ثبت قرائت کنتور',
      lines:[{service:service._id,sourceId:owner._id,...line}]});
    await sample.validate();
    draftFromBill(sample,[mapping]);
    bill = (await sample.save()).toObject();
  }
  draftFromBill(bill,[mapping]);
  console.log('پایه:',bill.subtotal,'| مالیات:',bill.tax,'ریال');
  console.log('قبض آزمایشی آماده است:',bill.number,'| مبلغ:',bill.total,'ریال | روش تسویه: نسیه');
  console.log('سامانه مؤدیان ← صورتحساب‌ها ← از روی قبض. سند مالیاتی ایجاد یا ارسال نشد.');
}
try { await seed(); }
catch (error) {
  process.exitCode = 1;
  console.error(error.code==='ENOENT' ? 'فایل config/moadian-buyer.json را وارد کنید.' :
    error.code===11000 ? 'رکورد تکراری است. شناسه و شماره قرارداد را بررسی کنید.' :
    error.name==='MongoServerSelectionError' ? 'اتصال به MongoDB محلی برقرار نشد.' :
    error.name==='SyntaxError' ? 'ساختار JSON خریدار را بررسی کنید.' : error.message);
} finally { await mongoose.disconnect(); }
