import { eligible, submitLegacy, inquireLegacy } from '../services/moadian/legacyDelivery.js';
import { submissionLedger } from '../services/moadian/delivery.js';
import { activeCredentials } from '../services/moadian/credentialStore.js';
import { superuserOnly } from '../controllers/systemSettingsController.js';
import { reviewId, requireApproval } from '../services/moadian/allocation.js';
import { InputError } from '../services/moadian/drafts.js';
import TaxAdjustment from '../models/TaxAdjustment.js';
import { TaxProduct, TaxInvoice, ManualInvoice, TaxSubmission } from '../models/TaxDocuments.js';
import { checkEnvelope } from '../services/moadian/envelopeCheck.js';
import Payment from '../models/Payment.js';
import User from '../models/User.js';
import SystemSettings from '../models/SystemSettings.js';
import { previewSale } from '../services/moadian/salePreview.js';
import { Router } from 'express';
import mongoose from 'mongoose';
import TaxProfile from '../models/TaxProfile.js';
import { findDraft } from '../models/TaxDocuments.js';
import Bill from '../models/Bill.js';
import { normalizeDigits } from '../utils/normalize.js';
import { MAX_SERIAL, makeTaxId, parseLastSerial } from '../services/moadian/taxId.js';

const counter = new mongoose.Schema({
  _id: String, // One series per fiscal memory, even across fiscal years.
  companyId: { type: String, required: true, immutable: true },
  last: { type: Number, min: 0, max: MAX_SERIAL, required: true, validate: Number.isSafeInteger },
  changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });
const Counter = mongoose.model('TaxSerialCounter', counter);

// Never advance the counter outside the transaction that freezes the invoice.
export async function nextSerial(memoryId, companyId, session) {
  if (!session?.inTransaction()) throw Error('Invoice transaction required');
  const row = await Counter.findOneAndUpdate(
    { _id: memoryId, companyId, last: { $lt: MAX_SERIAL } },
    { $inc: { last: 1 } }, { new: true, session },
  );
  if (!row) throw Error('Missing or exhausted fiscal counter');
  return row.last;
}

const router = Router({ mergeParams: true });
router.use(async (req, res, next) => {
  const profile = await TaxProfile.findById(res.locals.taxCompany).lean();
  if (!profile) return res.status(409).json({ message: 'ابتدا شناسه حافظه را ذخیره کنید.' });
  if (profile.memoryId !== req.params.memory)
    return res.status(409).json({ message: 'حافظه تغییر کرده است. صفحه را تازه کنید.' });
  res.locals.memory = profile.memoryId;
  next();
});
router.get('/', async (req, res) => {
  const row = await Counter.findById(res.locals.memory).lean();
  if (row && row.companyId !== res.locals.taxCompany) return res.sendStatus(409);
  const hello = await mongoose.connection.db.admin().command({hello:1});
  const transactions = !!(hello.setName || hello.msg === 'isdbgrid');
  res.json({ last: row?.last ?? null, transactions });
});
router.put('/', superuserOnly, async (req, res) => {
  const { taxCompany: companyId, memory: _id } = res.locals;
  const last = parseLastSerial(normalizeDigits(typeof req.body?.last === 'string' ? req.body.last : '').trim());
  makeTaxId(_id, Date.now(), last + 1);
  const changedBy = req.user._id;
  if (req.body.previous === null) {
    await Counter.create({ _id, companyId, last, changedBy });
  } else {
    const previous = req.body.previous;
    if (!Number.isSafeInteger(previous) || previous < 0 || last <= previous)
      return res.status(400).json({ message: 'سریال باید از مقدار قبلی بزرگ‌تر باشد.' });
    const result = await Counter.updateOne({ _id, companyId, last: previous }, { $set: { last, changedBy } });
    if (!result.modifiedCount) return res.status(409).json({ message: 'شمارنده تغییر کرده است. دوباره بارگیری کنید.' });
  }
  res.json({ last });
});
router.get('/preview/:id', async (req, res) => {
  const { taxCompany: companyId, memory } = res.locals;
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) return res.sendStatus(400);
  if (await TaxSubmission.exists({ companyId, invoice: req.params.id }))
    return res.status(409).json({ message: 'این سند سابقه ارسال دارد.' });
  const draft = await findDraft({ _id: req.params.id, companyId, status: 'draft',
    sentViaSepidar: { $ne: true } });
  if (!draft || draft.source !== 'manual' && !await Bill.exists({ _id: draft.bill, status: { $in: ['issued','partial','paid'] },
    settledBy: null, settlementOf: null }))
    return res.status(409).json({ message: 'وضعیت قبض یا ارسال قبلی اجازه شماره‌گذاری نمی‌دهد.' });
  if (draft.allocation) return res.status(409).json({message:'این سند قبلاً شماره گرفته است.'});
  const row = await Counter.findOne({ _id: memory, companyId }).lean();
  if (!row) return res.status(409).json({ message: 'ابتدا آخرین سریال حافظه را ثبت کنید.' });
  const serial = row.last + 1;
  res.json({ ...makeTaxId(memory, Date.now(), serial), serial, preview: true });
});
router.post('/sale-preview/:id', async (req, res) => {
  const { taxCompany: companyId, memory } = res.locals;
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) return res.sendStatus(400);
  if (await TaxSubmission.exists({ companyId, invoice: req.params.id }))
    return res.status(409).json({ message: 'این سند سابقه ارسال دارد.' });
  const draft = await findDraft({ _id: req.params.id, companyId, status: 'draft',
    sentViaSepidar: { $ne: true } });
  if (!draft) return res.status(409).json({ message: 'وضعیت ارسال پیش‌نویس را بررسی کنید.' });
  if (draft.allocation) return res.status(409).json({message:'این سند قبلاً شماره گرفته است.'});
  const result = await buildSale(draft,memory,req.body ?? {});
  result.review = reviewId(draft._id,result);
  const scenario = req.body?.simulation;
  if (scenario && !['success','reject','lost','pending'].includes(scenario))
    return res.status(400).json({ message: 'آزمون انتخاب‌شده معتبر نیست.' });
  if (req.body?.checkEnvelope === true || scenario) {
    try {
      result.envelopeCheck = await checkEnvelope(result.invoice, scenario);
    } catch {
      // Never forward child-process errors or OpenSSL stdout.
      result.envelopeCheck = { localOnly: true, verified: false };
    }
  }
  res.json(result);
});

async function buildSale(draft,memory,input,session=null) {
  const manual = draft.source === 'manual';
  const row = await Counter.findOne({_id:memory,companyId:draft.companyId}).session(session).lean();
  if (!row) throw new InputError('شمارنده حافظه تنظیم نشده است.');
  const settings = await SystemSettings.findById('system').select('company').session(session).lean();
  // Queries on a single MongoDB transaction must run sequentially.
  const bill = manual ? null : await Bill.findById(draft.bill)
    .select('contractor subtotal tax total paid status settledBy settlementOf lines').session(session).lean();
  const buyer = manual ? null : await User.findById(draft.contractor)
    .select('nationalId naturalOrLegal').session(session).lean();
  const records = manual ? [] : await Payment.find({ contractor:draft.contractor, status:'approved', 'allocations.bill':draft.bill })
    .select('contractor allocations status method amount tracking cheques.status operation._id')
    .sort({_id:1}).session(session).lean();
  const products = bill?.lines.some(line => line.charge)
    ? await TaxProduct.find({ companyId:draft.companyId, active:true }).session(session).lean() : [];
  return previewSale({draft,products,seller:settings?.company,bill,buyer,records,input,memory,serial:draft.allocation?.serial ?? row.last+1,
    now:draft.allocation?.invoice?.header?.indatim ?? Date.now()});
}

router.post('/allocate/:id', superuserOnly, async (req,res) => {
  const {taxCompany:companyId,memory} = res.locals;
  const id = req.params.id;
  if (!/^[a-f0-9]{24}$/i.test(id) || req.body?.confirm !== true)
    throw new InputError('تأیید صریح شماره‌گذاری لازم است.');
  const result = await mongoose.connection.transaction(async session=>{
    const draft = await findDraft({_id:id,companyId,status:'draft',sentViaSepidar:{$ne:true}},session);
    if (!draft) throw new InputError('سند پیدا نشد یا از سپیدار ارسال شده است.');
    if (draft.allocation) {
      if (draft.allocation.memory !== memory) throw new InputError('سند قبلاً با حافظه دیگری شماره گرفته است.');
      return {allocation:draft.allocation,reused:true};
    }
    if (!await TaxProfile.exists({_id:companyId,memoryId:memory}).session(session) ||
        await TaxSubmission.exists({companyId,invoice:id}).session(session) ||
        await TaxAdjustment.exists({companyId,invoice:id,taxid:{$type:'string'}}).session(session))
      throw new InputError('حافظه تغییر کرده یا سند سابقه ثبت دارد.');
    const sale = await buildSale(draft,memory,req.body,session);
    requireApproval(req.body,id,sale);
    const {invoice} = sale;
    const {taxid,indatim} = invoice.header;
    const serial = await nextSerial(memory,companyId,session);
    if (makeTaxId(memory,indatim,serial).taxid !== taxid)
      throw new InputError('شمارنده تغییر کرده است. پیش‌نمایش را تکرار کنید.');
    const allocation = {memory,serial,taxid,issuedAt:new Date(indatim),actor:req.user._id,invoice};
    const Model = draft.source === 'manual' ? ManualInvoice : TaxInvoice;
    const write = await Model.updateOne({_id:id,companyId,allocation:{$exists:false},sentViaSepidar:{$ne:true}},
      {$set:{allocation}},{session,runValidators:true});
    if (write.modifiedCount !== 1) throw new InputError('سند تغییر کرده است. دوباره باز کنید.');
    return {allocation,reused:false};
  },{readConcern:{level:'snapshot'},writeConcern:{w:'majority'},readPreference:'primary'});
  res.json(result);
});

router.post('/delivery/:id',superuserOnly,async (req,res)=>{
  const {taxCompany:companyId,memory} = res.locals;
  const id = req.params.id;
  const action = req.body?.action;
  if (!req.is('application/json') || !/^[a-f0-9]{24}$/i.test(id) || !['submit','inquire'].includes(action))
    return res.sendStatus(400);
  const draft = await findDraft({_id:id,companyId});
  if (!draft?.allocation || draft.allocation.memory!==memory || draft.sentViaSepidar)
    throw new InputError('شماره قطعی، حافظه یا وضعیت سپیدار را بررسی کنید.');
  const existing = await TaxSubmission.findOne({companyId,invoice:id}).sort({createdAt:-1}).lean();
  if (action==='submit' && existing)
    return res.status(409).json({message:'قبلاً برای این سند اقدام شده است. فقط استعلام بگیرید.'});
  if (action==='inquire' && (!existing || String(existing._id)!==id || existing.memory!==memory))
    throw new InputError('درخواست متناظر پیدا نشد.');
  const settings = await SystemSettings.findById('system').select('company').lean();
  const {status,keys} = await activeCredentials(companyId,memory);
  if (status.locked || status.version!=='v1' || !keys.privateKey)
    throw new InputError('کلید فعال نسخه ۱ در دسترس نیست.');
  const config = {...keys,clientId:memory,companyNationalId:companyId,
    economicCode:normalizeDigits(settings?.company?.economicCode).trim()};
  if (action==='submit') {
    if (!eligible(draft,config,req.body) || await TaxAdjustment.exists({companyId,invoice:id,taxid:{$type:'string'}}))
      throw new InputError('تأیید ارسال یا شماره مالیاتی سند معتبر نیست.');
    const {invoice} = draft.allocation;
    const {tinb,bpc,setm} = invoice.header;
    const current = await buildSale(draft,memory,{tinb,bpc,setm});
    if (current.warnings.length || reviewId(id,current)!==reviewId(id,{invoice}))
      throw new InputError('اطلاعات فعلی با نسخه قطعی یکسان نیست. ارسال متوقف شد.');
  }
  const ledger = submissionLedger(TaxSubmission,req.user._id);
  try {
    const row = action==='submit' ? await submitLegacy(draft,config,req.body,ledger)
      : await inquireLegacy(existing,config,ledger);
    res.json({uid:row.uid,status:row.status,reference:row.reference,errorCode:row.errorCode});
  } catch {
    res.status(502).json({message:'نتیجه قطعی در دسترس نیست. سوابق را باز کنید. اگر شناسه درخواست دارید فقط استعلام بگیرید. اتصال و مالکیت حافظه را هم بررسی کنید.'});
  }
});

router.use((err, req, res, next) => {
  if (err.code === 20 && /transaction/i.test(err.message))
    return res.status(409).json({message:'ثبت قطعی شماره به MongoDB با Replica Set نیاز دارد. شمارنده تغییر نکرد.'});
  if (err instanceof RangeError) return res.status(400).json({ message: err.message });
  if (err.code === 11000) return res.status(409).json({ message: 'شمارنده قبلاً ثبت شده است. صفحه را تازه کنید.' });
  next(err);
});
export default router;
