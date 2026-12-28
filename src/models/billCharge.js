import mongoose from 'mongoose';
import { isDeepStrictEqual } from 'node:util';
import Contract from './Contract.js';
import ChargeTariff from './ChargeTariff.js';
import { chargeCost } from '../utils/chargeCost.js';
import { addJalaliDate } from '../utils/date.js';

const fraction = new mongoose.Schema({
  numerator: { type: String, required: true, match: /^\d+$/ },
  denominator: { type: String, required: true, match: /^[1-9]\d*$/ },
}, { _id: false });
const required = type => ({ type, required: true });
const objectId = mongoose.Schema.Types.ObjectId;
export const chargeSnapshot = new mongoose.Schema({
  tariff: { ...required(objectId), ref: 'ChargeTariff' }, tariffTitle: required(String),
  owner: { ...required(objectId), ref: 'User' }, ownershipId: required(objectId),
  start: required(String), end: required(String), days: required(Number), area: required(Number),
  calculationMethod: { ...required(String), enum: ['monthly', 'daily'] },
  roundingUnit: required(Number), annualFixedAmount: required(Number), annualRate: required(Number),
  periodFactor: required(fraction), effectiveUnitRate: required(fraction),
  vatExempt: required(Boolean), hasLevies: required(Boolean),
}, { _id: false });

// Recalculate from authoritative sources, never from a rounded display rate.
// Keep the prorated unit rate at decimal precision.
// Round only the final line amount using roundingUnit.
// Rounding the unit rate prematurely causes billing discrepancies.
// Ensure compatibility with Moadian invoice validation.
export async function validateChargeLines(bill, services) {
  const first = bill.lines[0];
  if (bill.settlementOf || bill.lines.some(l => !l.charge || l.water || l.deduction || l.deductedTax ||
      !l.sourceId.equals(first.sourceId))) throw new Error('ردیف‌های قبض شارژ معتبر نیستند.');
  const periodStart = first.charge.start;
  const periodEnd = addJalaliDate(bill.lines.at(-1).charge.end, -1);
  const contract = await Contract.findById(first.sourceId).session(bill.$session()).lean();
  const tariffs = await ChargeTariff.find({ deletedAt: null, effectiveFrom: { $lte: periodEnd },
    effectiveTo: { $gte: periodStart } }).session(bill.$session()).lean();
  if (!contract) throw new Error('قرارداد شارژ پیدا نشد.');
  const { calculationMethod, roundingUnit } = first.charge;
  const result = chargeCost({ contract, periodStart, periodEnd, calculationMethod, roundingUnit, tariffs, services });
  const [candidate] = result.candidates;
  const matches = !result.errors.length && result.candidates.length === 1 &&
    candidate.contractor === String(bill.contractor) && candidate.lines.length === bill.lines.length &&
    candidate.lines.every((expected, i) => {
      const line = bill.lines[i];
      return line.service.equals(expected.service) && line.contracts.length === 1 &&
        line.contracts[0].equals(first.sourceId) &&
        ['serviceCode', 'serviceTitle', 'unit', 'sourceType', 'quantity', 'rate', 'amount', 'tax']
          .every(key => expected[key] === line[key]) &&
        isDeepStrictEqual(line.charge.toObject({ flattenObjectIds: true }), expected.charge);
    });
  if (!matches) throw new Error('مالکیت، تعرفه یا مبلغ شارژ تغییر کرده است. پیش‌نمایش را بازبینی کنید.');
}
