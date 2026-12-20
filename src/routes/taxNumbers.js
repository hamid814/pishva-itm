import { superuserOnly } from '../controllers/systemSettingsController.js';
import { TaxSubmission } from '../models/TaxDocuments.js';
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

// Internal only. Future issuer must persist the invoice in this same transaction.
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
  res.json({ last: row?.last ?? null });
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
  const manual = draft.source === 'manual';
  const [row, settings, bill, buyer, records] = await Promise.all([
    Counter.findOne({ _id: memory, companyId }).lean(),
    SystemSettings.findById('system').select('company').lean(),
    manual ? null : Bill.findById(draft.bill).select('contractor subtotal tax total paid status settledBy settlementOf').lean(),
    manual ? null : User.findById(draft.contractor).select('nationalId naturalOrLegal').lean(),
    manual ? [] : Payment.find({ contractor: draft.contractor, status: 'approved', 'allocations.bill': draft.bill })
      .select('contractor allocations status method amount tracking cheques.status operation._id').sort({ _id: 1 }).lean(),
  ]);
  if (!row) return res.status(409).json({ message: 'شمارنده حافظه تنظیم نشده است.' });
  const result = previewSale({ draft, seller: settings?.company, bill, buyer, records, input: req.body ?? {},
    memory, serial: row.last + 1, now: Date.now() });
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

router.use((err, req, res, next) => {
  if (err instanceof RangeError) return res.status(400).json({ message: err.message });
  if (err.code === 11000) return res.status(409).json({ message: 'شمارنده قبلاً ثبت شده است. صفحه را تازه کنید.' });
  next(err);
});
export default router;
