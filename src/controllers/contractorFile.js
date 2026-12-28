import User from '../models/User.js';
import Contract from '../models/Contract.js';
import WaterSubscription from '../models/WaterSubscription.js';
import WaterReading from '../models/WaterReading.js';
import { formatJalaliDate } from '../utils/date.js';
import Bill from '../models/Bill.js';
import Payment from '../models/Payment.js';
import { available } from '../utils/paymentAllocation.js';
import { hasPermission, permissions as p } from '../rbac.js';
import { isId, tehranToday } from '../utils/subscriptionFields.js';

export function contractorFile(req, res) {
  return sendFile(res, req.params.id, {
    finance: hasPermission(req.actorRoles, p.readBills),
    water: hasPermission(req.actorRoles, p.readSubscriptions),
    readings: hasPermission(req.actorRoles, p.readReadings),
  });
}

export function myContractorFile(req, res) {
  return sendFile(res, String(req.user._id), { finance: true, water: true, personal: true });
}

async function sendFile(res, id, { finance, water, personal, readings }) {
  const fields = 'contractNumber area address plateNumber businessType contractStartDate contractEndDate';
  const owner = isId(id) && await User.findById(id)
    .select('name phoneNumber nationalId role ' + fields).lean();
  if (!owner) return res.status(404).json({ message: 'کاربر پیدا نشد.' });
  const contracts = await Contract.find({ user: id }).select(fields).sort({ contractNumber: 1 }).lean();
  if (owner.contractNumber) contracts.unshift(Object.fromEntries(
    ['_id', ...fields.split(' ')].map(key => [key, owner[key]])));
  if (!personal && !contracts.length && owner.role !== 'contractor') {
    return res.status(404).json({ message: 'پرونده‌ای برای این کاربر وجود ندارد.' });
  }
  const billFilter = { contractor: id };
  billFilter.status = { $in: ['issued', 'partial', 'paid', 'cancelled'] };
  const [subscriptions, bills, payments] = await Promise.all([
    water
      ? WaterSubscription.find({ contracts: { $in: contracts.map(c => c._id),
          ...(personal && { $not: { $elemMatch: { $nin: contracts.map(c => c._id) } } }) } })
        .select('contracts meterSerialNumber meterType latestMeterStatus latestReading readingOrder street')
        .populate('street', 'name').sort({ readingOrder: 1 }).lean() : null,
    finance ? Bill.find(billFilter)
      .select('number issuedOn dueOn total paid status settledBy lines._id lines.serviceTitle lines.serviceCode lines.contracts lines.sourceId lines.discount lines.charge.start lines.charge.end lines.total lines.paid lines.quantity lines.water.start lines.water.end lines.water.isEstimated')
      .sort({ issuedOn: -1, _id: -1 }).lean() : null,
    finance ? Payment.find({ contractor: id })
      .select('bill amount receivedOn method tracking status allocations.bill allocations.line allocations.amount cheques.amount cheques.status')
      .sort({ receivedOn: -1, _id: -1 }).lean() : null,
  ]);
  let meterReadings = null;
  if (subscriptions && (personal || readings)) {
    const rows = await WaterReading.find({
      subscription: { $in: subscriptions.map(s => s._id) },
      cancelled: { $ne: true }, isEstimated: { $ne: true }, value: { $type: 'number' },
    }).select('subscription readingDate value -_id').sort({ subscription: 1, readingDate: 1 }).lean();
    meterReadings = rows.map(row => ({ ...row, readingDate: formatJalaliDate(row.readingDate) }));
  }
  for (const payment of payments || []) {
    payment.unallocated = payment.status === 'approved' ? available(payment) : 0;
    delete payment.cheques;
  }
  res.set('Cache-Control', 'private, no-store').json({ owner, contracts, subscriptions, meterReadings, bills, payments, today: tehranToday() });
}
