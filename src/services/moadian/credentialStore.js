import TaxCredential from '../../models/TaxCredential.js';
import TaxProfile from '../../models/TaxProfile.js';
import { environmentKeys, masterReady, openKeys, prepareKeys, sealKeys } from './keyVault.js';
import { checkLegacyConnection } from './legacyConnection.js';
import { checkMoadianConnection } from './checkConnection.js';
import { normalizeDigits } from '../../utils/normalize.js';

const scope = (company,memory) => company + ':' + memory;
export async function activeCredentials(company,memory) {
  const record = memory && await TaxCredential.findById(scope(company,memory)).select('+sealed').lean();
  const status = {environment:!!process.env.MOADIAN_KEY_PEM, ready:masterReady(), revision:record?.revision ?? 0,
    fingerprint:record?.fingerprint, updatedAt:record?.updatedAt, version:record?.version};
  if (!record) return {status, keys:environmentKeys()};
  try { return {status, keys:openKeys(record)}; }
  catch { return {status:{...status,locked:true}, keys:{}}; }
}

export async function activateCredential(req,res,id,company) {
  const {version,memoryId,revision,source,key,password,cert} = req.body;
  const fail = (status,message) => res.status(status).json({message});
  if (!masterReady()) return fail(503,'رمز اصلی ذخیره‌سازی روی سرور تنظیم نشده است.');
  if (!['v1','v2'].includes(version) || !['file','environment'].includes(source) ||
      !Number.isSafeInteger(revision) || revision < 0 || typeof memoryId !== 'string' ||
      !/^[A-Z0-9]{6}$/.test(memoryId) || req.body.confirmed !== true)
    return fail(400,'درخواست فعال‌سازی معتبر نیست.');
  if (source === 'file' && (typeof key !== 'string' || typeof password !== 'string' || password.length > 128 ||
      (cert != null && typeof cert !== 'string'))) return fail(400,'فایل یا رمز معتبر نیست.');
  const current = await TaxProfile.findById(id).lean();
  const conflict = () => fail(409,'حافظه یا نسخه کلید تغییر کرده است. صفحه را تازه کنید.');
  if (current?.memoryId !== memoryId) return conflict();
  const {status} = await activeCredentials(id,memoryId);
  if (status.revision !== revision) return conflict();
  if (status.locked) return fail(409,'کلید ذخیره‌شده باز نشد. ابتدا رمز اصلی سرور را بررسی کنید.');
  let keys;
  try {
    keys = prepareKeys(source === 'environment' ? environmentKeys() :
      {privateKey:key,passphrase:password,certificate:cert});
  } catch { return fail(400,'فایل کلید، رمز آن و تطابق و تاریخ گواهی را بررسی کنید.'); }
  if (version === 'v2' && !keys.certificate) return fail(400,'برای نسخه ۲ گواهی متناظر را انتخاب کنید.');
  const verify = version === 'v1' ? checkLegacyConnection : checkMoadianConnection;
  const result = await verify({...keys,clientId:memoryId,companyNationalId:id,
    economicCode:normalizeDigits(company.economicCode).trim()});
  if (!result.verified) {
    const reason = {
      V1_OWNER:'شماره اقتصادی شرکت و مالک حافظه تطابق ندارند.',
      V1_NO_OWNER:'شماره اقتصادی شرکت را بررسی کنید.',
      V1_TOKEN:'دریافت توکن با کلید جدید ممکن نشد.',
      V1_MEMORY:'استعلام حافظه ناموفق بود.',
      OWNER_MISMATCH:'شناسه ملی مالک حافظه مغایرت دارد.',
      MEMORY_NOT_ACTIVE:'حافظه فعال نیست.',
    }[result.reason] ?? 'ارتباط با سامانه یا تأیید مالکیت حافظه ناموفق بود.';
    return fail(409,reason + ' کلید تغییر نکرد.');
  }
  const _id = scope(id,memoryId);
  const sealed = sealKeys(keys,_id,revision+1);
  if ((await TaxProfile.findById(id).lean())?.memoryId !== memoryId) return conflict();
  try {
    const saved = await TaxCredential.findOneAndUpdate({_id,revision},
      {$set:{sealed,version,fingerprint:keys.fingerprint,updatedBy:req.user._id},$inc:{revision:1}},
      {upsert:revision===0,new:true,runValidators:true,writeConcern:{w:'majority'}}).lean();
    if (!saved) return conflict();
    return res.json({activated:true,revision:saved.revision});
  } catch (error) {
    if (error.code === 11000) return conflict();
    return fail(503,'ذخیره کلید تأیید نشد. وضعیت را دوباره بررسی کنید.');
  }
}
