import TaxAdjustment from '../models/TaxAdjustment.js';
import { findDraft } from '../models/TaxDocuments.js';
import { prepareAdjustment, referenceEntry } from '../services/moadian/references.js';
import TaxProfile from '../models/TaxProfile.js';
import User from '../models/User.js';
import { manualDraft } from '../services/moadian/manual.js';
import { visitDate } from '../utils/subscriptionFields.js';
import { authorize } from '../middlewares/authMiddleware.js';
import { permissions as p } from '../rbac.js';
import { taxList } from '../controllers/taxWorkspace.js';
import taxNumbers from './taxNumbers.js';
import { Router } from 'express';
import { createHash } from 'node:crypto';
import Bill from '../models/Bill.js';
import Service from '../models/Service.js';
import SystemSettings from '../models/SystemSettings.js';
import { ManualInvoice, TaxProduct, TaxInvoice, TaxSubmission } from '../models/TaxDocuments.js';
import { normalizeDigits } from '../utils/normalize.js';
import { draftFromBill, mapping, chargeMapping, InputError } from '../services/moadian/drafts.js';

const router = Router({ mergeParams: true });
router.use(async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  const settings = await SystemSettings.findById('system').lean();
  const id = normalizeDigits(settings?.company?.nationalId).trim();
  if (!/^\d{11}$/.test(id) || id !== normalizeDigits(req.params.companyId))
    return res.status(409).json({ message: 'شناسه ملی شرکت را بررسی و صفحه را تازه کنید.' });
  res.locals.taxCompany = id;
  next();
});

router.get('/list', taxList);
router.use('/numbers/:memory', authorize(p.taxBatch), taxNumbers);
router.get('/', async (req, res) => {
  const companyId = res.locals.taxCompany;
  const [services, products] = await Promise.all([
    Service.find().select('title unit isActive code').sort({ title: 1 }).lean(),
    TaxProduct.find({ companyId }).select('service sstid mu basisPoints active chargeExempt').lean(),
  ]);
  res.json({ services, products });
});

router.put('/products/:id', authorize(p.taxProducts), async (req, res) => {
  const service = req.params.id;
  const companyId = res.locals.taxCompany;
  if (!/^[a-f\d]{24}$/i.test(service) || !await Service.exists({ _id: service }))
    return res.status(404).json({ message: 'خدمت پیدا نشد.' });
  const charge = await Service.exists({ _id: service, code: { $in: ['charge-fixed', 'charge-variable'] } });
  const values = charge ? chargeMapping(mapping(req.body), req.body.chargeExempt) : mapping(req.body);
  await TaxProduct.updateOne({ companyId, service }, { $set: { ...values, updatedBy: req.user._id } },
    { upsert: true, runValidators: true });
  res.json({ saved: true });
});

function buyerSnapshot(user) {
  return { buyer:user.name, buyerId:user.nationalId, naturalOrLegal:user.naturalOrLegal,
    tinb:user.economicCode || '', bpc:user.postalCode || '' };
}

router.post('/buyer', authorize(p.taxCreate), async (req, res) => {
  const nationalId = normalizeDigits(req.body?.nationalId).trim();
  if (!/^\d{10,11}$/.test(nationalId)) throw new InputError('کد ملی یا شناسه ملی را کامل وارد کنید.');
  const matches = await User.find({ nationalId, role:'contractor', isActive:true })
    .select('name nationalId naturalOrLegal economicCode postalCode').limit(2).lean();
  if (matches.length !== 1) throw new InputError(matches.length
    ? 'چند طرف قرارداد با این شناسه وجود دارد. اطلاعات را دستی وارد کنید.'
    : 'طرف قرارداد فعال پیدا نشد. اطلاعات را دستی وارد کنید.');
  res.json(buyerSnapshot(matches[0]));
});

router.post('/manual', authorize(p.taxCreate), async (req, res) => {
  const companyId = res.locals.taxCompany;
  const input = req.body ?? {};
  const [services, products] = await Promise.all([
    Service.find({ isActive:true, code: { $nin:['charge-fixed','charge-variable'] } }).select('title unit').lean(),
    TaxProduct.find({ companyId, active:true }).select('service sstid mu basisPoints').lean(),
  ]);
  const names = new Map(services.map(s=>[String(s._id),s]));
  const catalog = new Map(products.filter(p=>names.has(String(p.service)))
    .map(p=>[String(p.service),{ ...p, ...names.get(String(p.service)) }]));
  const draft = { companyId, ...manualDraft(input,catalog) };
  if (!visitDate(draft.issuedOn)) throw new InputError('تاریخ شمسی معتبر تا امروز را وارد کنید.');
  const version = createHash('sha256').update(JSON.stringify(draft)).digest('hex');
  if (input.version === undefined) return res.json({draft,version});
  if (version !== input.version)
    return res.status(409).json({message:'اطلاعات یا نرخ‌ها تغییر کرده‌اند. دوباره پیش‌نمایش بگیرید.'});
  const saved = await ManualInvoice.create({ ...draft, createdBy:req.user._id,
    sepidarChanges:draft.sentViaSepidar ? [{marked:true,by:req.user._id,at:new Date()}] : undefined });
  return res.status(201).json({draft:saved, history:[]});
});

router.post('/drafts', authorize(p.taxCreate), async (req, res) => {
  const companyId = res.locals.taxCompany;
  const number = normalizeDigits(typeof req.body?.number === 'string' ? req.body.number : '').trim();
  if (!number || number.length > 40) throw new InputError('شماره قبض را وارد کنید.');
  const bill = await Bill.findOne({ number }).populate('contractor', 'name nationalId naturalOrLegal economicCode postalCode').lean();
  if (!bill?.contractor) throw new InputError('قبض یا طرف قرارداد پیدا نشد.');
  if (await TaxInvoice.exists({ companyId, bill: bill._id }))
    return res.status(409).json({ message: 'این قبض پیش‌نویس دارد. از فهرست یا جستجوی شماره قبض بازش کنید.' });
  const products = await TaxProduct.find({ companyId, active: true }).sort({ _id: 1 }).lean();
  const draft = { companyId, ...draftFromBill(bill, products), contractor: bill.contractor._id,
    ...buyerSnapshot(bill.contractor) };
  const version = createHash('sha256').update(JSON.stringify(draft)).digest('hex');
  if (req.body.version === undefined) return res.json({ draft, version });
  if (version !== req.body.version)
    return res.status(409).json({ message: 'اطلاعات تغییر کرده است. پیش‌نمایش را دوباره بگیرید.' });
  const { sentViaSepidar = false } = req.body;
  if (typeof sentViaSepidar !== 'boolean') throw new InputError('وضعیت ارسال نامعتبر است.');
  const document = { ...draft, createdBy: req.user._id, sentViaSepidar,
    sepidarChanges: sentViaSepidar ? [{ marked: true, by: req.user._id, at: new Date() }] : undefined };
  let saved;
  if (bill.lines.some(line => line.charge)) {
    // Serialize the first tax record with optimistic cancellation of the same bill.
    try {
      saved = await Bill.db.transaction(async session => {
        const lock = await Bill.updateOne({ _id: bill._id, __v: bill.__v, status: bill.status },
          { $inc: { __v: 1 } }, { session, timestamps: false });
        if (!lock.matchedCount) throw new InputError('قبض تغییر کرده است. پیش‌نمایش را تکرار کنید.');
        return new TaxInvoice(document).save({ session });
      });
    } catch (error) {
      if (error.code === 20) throw new InputError('ذخیره امن سند شارژ نیاز به پشتیبانی تراکنش در پایگاه داده دارد.');
      throw error;
    }
  } else saved = await TaxInvoice.create(document);
  res.status(201).json({ draft: saved, history: [] });
});

const latestReference = (companyId,invoice) => TaxAdjustment.findOne({
  companyId,invoice,taxid:{$type:'string'},
}).sort({revision:-1}).lean();

router.post('/drafts/:id/reference', authorize(p.taxUpdate), async (req,res) => {
  const companyId = res.locals.taxCompany;
  const invoice = req.params.id;
  if (!/^[a-f0-9]{24}$/i.test(invoice)) throw new InputError('سند مبنا معتبر نیست.');
  const source = await findDraft({companyId,_id:invoice});
  if (!source) return res.status(404).json({message:'سند پیدا نشد.'});
  if (source.lines?.some(line => line.chargeExempt))
    throw new InputError('اصلاح مالیاتی شارژ تا تعیین زنجیره سند جایگزین مسدود است.');
  const last = await TaxAdjustment.findOne({companyId,invoice}).sort({revision:-1}).lean();
  const head = await latestReference(companyId,invoice);
  const attempt = await TaxSubmission.findOne({companyId,invoice}).sort({createdAt:-1}).lean();
  if (attempt ? attempt.status !== 'accepted' : !source.sentViaSepidar)
    throw new InputError('ابتدا سابقه پذیرش یا ارسال قبلی از سپیدار را بررسی کنید.');
  const profile = await TaxProfile.findById(companyId).lean();
  const entry = referenceEntry(source,head,last,req.body,profile?.memoryId);
  const saved = await TaxAdjustment.create({companyId,invoice,...entry,
    revision:(last?.revision ?? 0)+1,createdBy:req.user._id});
  res.status(201).json({saved});
});

router.post('/drafts/:id/adjustment', authorize(p.taxCreate), async (req, res) => {
  const companyId = res.locals.taxCompany;
  const invoice = req.params.id;
  if (!/^[a-f0-9]{24}$/i.test(invoice)) throw new InputError('سند مبنا معتبر نیست.');
  const source = await findDraft({ companyId, _id:invoice });
  if (!source) return res.status(404).json({ message:'سند مبنا پیدا نشد.' });
  if (source.lines?.some(line => line.chargeExempt))
    throw new InputError('اصلاح مالیاتی شارژ تا تعیین زنجیره سند جایگزین مسدود است.');
  const last = await TaxAdjustment.findOne({companyId,invoice}).sort({revision:-1}).lean();
  const result = prepareAdjustment(source,await latestReference(companyId,invoice),req.body);
  const revision = (last?.revision ?? 0) + 1;
  const version = createHash('sha256').update(JSON.stringify([companyId,invoice,revision,result])).digest('hex');
  if (req.body.version === undefined) return res.json({result,version});
  if (req.body.version !== version) return res.status(409).json({message:'پیش‌نویس تغییر کرده است. دوباره بررسی کنید.'});
  const saved = await TaxAdjustment.create({companyId,invoice,revision,...result,createdBy:req.user._id});
  res.status(201).json({saved});
});

router.patch('/drafts/:id/sepidar', authorize(p.taxUpdate), async (req, res) => {
  const companyId = res.locals.taxCompany;
  const marked = req.body?.sentViaSepidar;
  if (!/^[a-f0-9]{24}$/i.test(req.params.id) || typeof marked !== 'boolean')
    throw new InputError('وضعیت ارسال نامعتبر است.');
  if (await TaxSubmission.exists({ companyId, invoice: req.params.id }))
    return res.status(409).json({ message: 'برای این سند سابقه ارسال از نیما ثبت شده است.' });
  if (await latestReference(companyId,req.params.id))
    throw new InputError('برای این سند شماره مالیاتی ثبت شده است.');
  const Model = await ManualInvoice.exists({companyId,_id:req.params.id}) ? ManualInvoice : TaxInvoice;
  const updated = await Model.findOneAndUpdate({
    _id: req.params.id, companyId, status: 'draft', allocation: { $exists:false },
    sentViaSepidar: marked ? { $ne: true } : true,
  }, {
    $set: { sentViaSepidar: marked },
    $push: { sepidarChanges: { marked, by: req.user._id, at: new Date() } },
  }, { new: true, runValidators: true }).select('sentViaSepidar').lean();
  if (!updated) return res.status(409).json({ message: 'وضعیت تغییر کرده است. پیش‌نویس را دوباره باز کنید.' });
  res.json({ sentViaSepidar: updated.sentViaSepidar });
});

router.get('/drafts/:number', async (req, res) => {
  const companyId = res.locals.taxCompany;
  const number = normalizeDigits(req.params.number).trim().toUpperCase();
  const Model = number.startsWith('M-') ? ManualInvoice : TaxInvoice;
  const draft = await Model.findOne({ companyId, number }).lean();
  if (!draft) return res.status(404).json({ message: 'پیش‌نویس پیدا نشد.' });
  const history = await TaxSubmission.find({ companyId, invoice: draft._id }).sort({ createdAt: -1 })
    .select('createdAt updatedAt status reference errorCode uid +events').lean();
  const head = await latestReference(companyId,draft._id);
  const chain = head ? await TaxAdjustment.find({companyId,invoice:draft._id,taxid:{$type:'string'}})
    .select('taxid irtaxid kind revision').sort({revision:1}).lean() : [];
  const proposal = await TaxAdjustment.findOne({companyId,invoice:draft._id}).sort({revision:-1}).lean();
  if (draft.source === 'manual') return res.json({draft,history,proposal,head,chain,cancelled:false});
  const bill = await Bill.findById(draft.bill).select('status settledBy').lean();
  res.json({ draft, history, proposal, head, chain, cancelled: !bill || bill.status === 'cancelled' || !!bill.settledBy });
});

router.use((err, req, res, next) => {
  if (err instanceof InputError) return res.status(400).json({ message: err.message });
  if (err.code === 11000) return res.status(409).json({ message: 'رکورد تکراری است. فهرست را تازه کنید.' });
  next(err);
});
export default router;
