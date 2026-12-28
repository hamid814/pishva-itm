import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import Contract from '../models/Contract.js';
import Bill from '../models/Bill.js';
import Service from '../models/Service.js';
import ChargeTariff from '../models/ChargeTariff.js';
import SystemSettings, { chargeDefaults } from '../models/SystemSettings.js';
import { defaultDueOn } from '../controllers/systemSettingsController.js';
import { chargeCost } from '../utils/chargeCost.js';
import { normalizeDigits } from '../utils/normalize.js';
import { isId, parseDate, tehranToday } from '../utils/subscriptionFields.js';

export const digest = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');
export function requireInput(ok, message, status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status });
}

function day(value) {
  requireInput(parseDate(value), 'تاریخ شمسی معتبر نیست.');
  return normalizeDigits(value);
}

export async function previewCharge(input, { batch, session = null } = {}) {
  const ids = batch ? input.contractIds.map(String) : input.contractIds;
  requireInput(Array.isArray(ids) && ids.length && ids.every(isId), 'قراردادها را مشخص کنید.');
  const contractIds = [...new Set(ids.map(id => id.toLowerCase()))];
  const periodStart = day(input.periodStart), periodEnd = day(input.periodEnd);
  requireInput(periodStart <= periodEnd, 'پایان دوره پیش از شروع آن است.');
  const settings = await SystemSettings.findById('system').select('chargeBilling preferences.dueDays')
    .session(session).lean();
  const { calculationMethod: defaultMethod, roundingUnit } = settings?.chargeBilling ?? chargeDefaults;
  const calculationMethod = input.calculationMethod ?? defaultMethod;
  requireInput(['monthly', 'daily'].includes(calculationMethod), 'روش محاسبه معتبر نیست.');
  const previewOn = tehranToday();
  const dueDays = settings?.preferences?.dueDays ?? null;
  const dueOn = input.dueOn ? day(input.dueOn) : await defaultDueOn();
  requireInput(batch || (dueOn && dueOn >= previewOn), 'سررسید امروز یا پس از آن را مشخص کنید.');
  const options = { contractIds, periodStart, periodEnd, calculationMethod, roundingUnit,
    defaultMethod, previewOn, dueDays, dueOn };
  const contracts = await Contract.find({ _id: { $in: contractIds } })
    .select('contractNumber contractStartDate contractEndDate area ownershipHistory').session(session).lean();
  const byId = new Map(contracts.map(c => [String(c._id), c]));
  const services = await Service.find({ code: { $in: ['charge-fixed', 'charge-variable'] },
    isActive: true }).session(session).lean();
  const tariffs = await ChargeTariff.find({ deletedAt: null, effectiveFrom: { $lte: periodEnd },
    effectiveTo: { $gte: periodStart } }).select('-history').sort({ effectiveFrom: 1 }).session(session).lean();
  const bills = await Bill.find({ status: { $in: ['issued', 'partial', 'paid'] },
    'lines.sourceId': { $in: contractIds }, 'lines.charge': { $exists: true },
    ...(batch && { batch: { $ne: batch } }) })
    .select('lines.sourceId lines.charge.start lines.charge.end lines.charge.calculationMethod status')
    .sort({ _id: 1 }).session(session).lean();
  const coverage = new Map();
  for (const bill of bills) {
    const first = bill.lines[0];
    const contractId = String(first.sourceId);
    if (!coverage.has(contractId)) coverage.set(contractId, []);
    coverage.get(contractId).push({ contractId, billId: bill._id, status: bill.status,
      start: first.charge.start, end: bill.lines.at(-1).charge.end, calculationMethod: first.charge.calculationMethod });
  }
  const results = contractIds.map(contractId => {
    const contract = byId.get(contractId);
    const rows = coverage.get(contractId) ?? [];
    try {
      if (!contract) throw new RangeError('قرارداد پیدا نشد.');
      const result = chargeCost({ contract, services, tariffs, coverage: rows, ...options });
      for (const candidate of result.candidates) {
        candidate.key = [contractId, candidate.contractor, candidate.start, candidate.end].join(':');
        const used = new Set(candidate.lines.map(l => l.charge.tariff));
        candidate.sourceHash = digest([candidate, previewOn, defaultMethod, dueDays,
          tariffs.filter(t => used.has(String(t._id))).map(t => t.__v),
          rows.filter(r => r.start.slice(0, 4) <= periodEnd.slice(0, 4) && r.end.slice(0, 4) >= periodStart.slice(0, 4))
            .map(r => [r.billId, r.start, r.end, r.calculationMethod])]);
      }
      return { ...result, contractNumber: contract.contractNumber, coverage: rows };
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      return { contractId, candidates: [], errors: [{ message: error.message }], warnings: [] };
    }
  });
  const candidates = results.flatMap(r => r.candidates);
  const total = candidates.reduce((sum, c) => sum + c.total, 0);
  requireInput(Number.isSafeInteger(total), 'جمع مبالغ خارج از محدوده است.');
  return { ...options, results, total, count: candidates.length,
    requiresConfirmation: results.some(r => r.requiresConfirmation), fingerprint: digest([options, results]) };
}

export function checkDraft(bill, candidate) {
  if (!candidate || candidate.sourceHash !== bill.sourceHash) return 'داده‌های مبنا یا پوشش تغییر کرده است.';
  if (!bill.dueOn || bill.dueOn < tehranToday()) return 'سررسید را دوباره تعیین کنید.';
  return null;
}

// Each selected bill has its own transaction. The contract write serializes
// transfers and competing issues. The unique day reservation also works standalone.
export async function issueCharge(batch, draft, actor, transactional) {
  async function commit(session) {
    const contractId = draft.lines[0].sourceId;
    if (session) {
      const locked = await Contract.collection.updateOne({ _id: contractId },
        { $inc: { chargeRevision: 1 } }, { session });
      requireInput(locked.matchedCount, 'قرارداد در دسترس نیست.', 409);
    }
    const fresh = await previewCharge({ ...batch, contractIds: [contractId] }, { batch: batch._id, session });
    const candidate = fresh.results[0].candidates.find(c => c.key === draft.candidateKey);
    const stale = checkDraft(draft, candidate);
    requireInput(!stale, stale, 409);
    if (session) {
      await ChargeTariff.collection.updateMany({ _id: { $in: draft.lines.map(l => l.charge.tariff) } },
        { $inc: { issueRevision: 1 } }, { session });
    }
    return Bill.issueDraft(draft._id, { version: draft.__v, issuedBy: actor,
      issuedOn: fresh.previewOn, session });
  }
  if (!transactional) return commit(null);
  return mongoose.connection.transaction(commit);
}
