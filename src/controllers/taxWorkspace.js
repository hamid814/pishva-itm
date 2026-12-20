import { parseDate } from '../utils/subscriptionFields.js';
import SystemSettings from '../models/SystemSettings.js';
import TaxProfile from '../models/TaxProfile.js';
import Bill from '../models/Bill.js';
import { ManualInvoice, TaxInvoice, TaxSubmission } from '../models/TaxDocuments.js';
import { normalizeDigits } from '../utils/normalize.js';
import { listOptions, listPipeline } from '../services/moadian/workspace.js';

export async function taxWorkspace(req, res) {
  res.set('Cache-Control', 'no-store');
  const settings = await SystemSettings.findById('system').select('company').lean();
  const id = normalizeDigits(settings?.company?.nationalId).trim();
  if (!/^\d{11}$/.test(id)) return res.json({ companyId: null });
  const profile = await TaxProfile.findById(id).lean();
  res.json({ companyId: id, name: settings.company.name, memoryId: profile?.memoryId ?? '' });
}

export async function taxList(req, res) {
  const options = listOptions(req.query);
  if (!options || [options.from,options.to].some(day => day && !parseDate(day))) return res.status(400).json({ message: 'پارامترهای جستجو یا تاریخ شمسی معتبر نیستند.' });
  const [results] = await TaxInvoice.aggregate(listPipeline(res.locals.taxCompany, options,
    Bill.collection.name, TaxSubmission.collection.name, ManualInvoice.collection.name)).allowDiskUse(true);
  res.json({ ...results, page: options.page, limit: options.limit,
    total: results.count[0]?.value ?? 0, count: undefined });
}
