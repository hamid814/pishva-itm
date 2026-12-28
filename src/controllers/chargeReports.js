import Bill from '../models/Bill.js';
import Payment from '../models/Payment.js';
import Contract from '../models/Contract.js';
import User from '../models/User.js';
import ChargeTariff from '../models/ChargeTariff.js';
import { addJalaliDate as add, parseJalaliDate } from '../utils/date.js';
import { normalizeDigits } from '../utils/normalize.js';
import { parseDate, tehranToday, isId } from '../utils/subscriptionFields.js';

const active = ['issued', 'partial', 'paid'];
const limit = 20;
const days = (a, b) => parseJalaliDate(b).diff(parseJalaliDate(a), 'days');
const max = (a, b) => a > b ? a : b;
const min = (a, b) => a < b ? a : b;
const yearOf = date => date.slice(0, 4);
const percent = (n, d) => d ? Math.round(n * 1000 / d) / 10 : 0;

function report(run) {
  return async (req, res) => {
    const q = req.query;
    const invalid = () => res.status(400).json({ message: 'بازه یا فیلتر گزارش معتبر نیست.' });
    if (Object.values(q).some(v => typeof v !== 'string' || v.length > 100)) return invalid();
    const start = normalizeDigits(q.start || ''), last = normalizeDigits(q.end || '');
    const page = Number(q.page || 1), number = normalizeDigits(q.contract || '');
    if (!parseDate(start) || !parseDate(last) || start > last ||
        !Number.isSafeInteger(page) || page < 1 || page > 1000000 ||
        (number && (!/^\d+$/.test(number) || !Number.isSafeInteger(+number))) ||
        (q.batch && !isId(q.batch)) || (q.status && ![...active, 'overdue'].includes(q.status)) ||
        (q.kind && !['fixed','variable'].includes(q.kind)) ||
        (q.basis && !['period','issued','received'].includes(q.basis))) return invalid();
    const filter = number ? { contractNumber: +number } : {};
    const ownerIds = q.owner ? await User.find({ name: { $regex: q.owner.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') } }).distinct('_id') : null;
    const result = await run({ ...q, start, end: add(last, 1), filter, ownerIds, skip: (page - 1) * limit });
    res.set('Cache-Control', 'no-store').json({ ...result, page, pages: Math.ceil(result.total / limit) });
  };
}

export function coverageRow(contract, bills, tariffs, start, end, names) {
  const row = { id: contract._id, number: contract.contractNumber, area: contract.area, parts: [], covered: 0 };
  if (!contract.contractStartDate) return { ...row, warning: 'تاریخ شروع قرارداد ثبت نشده است' };
  const from = max(start, contract.contractStartDate);
  const to = contract.contractEndDate ? min(end, add(contract.contractEndDate, 1)) : end;
  const owners = contract.ownershipHistory ?? [];
  const cuts = new Set([from, to]);
  for (const [a,b] of [...owners.map(o => [o.startDate,o.endDate]), ...bills.map(b => [b.start,b.end]),
    ...tariffs.map(t => [t.effectiveFrom,add(t.effectiveTo,1)])]) {
    for (const date of [a,b]) if (date && date > from && date < to) cuts.add(date);
  }
  const dates = [...cuts].sort();
  for (let i = 1; from < to && i < dates.length; i++) {
    const a = dates[i-1], b = dates[i];
    const owner = owners.find(o => o.startDate <= a && (!o.endDate || o.endDate > a));
    const bill = bills.find(r => r.start <= a && r.end > a);
    const tariff = tariffs.some(t => t.effectiveFrom <= a && t.effectiveTo >= a);
    if (bill) row.covered += days(a,b);
    row.parts.push({ start:a, end:add(b,-1), owner:names.get(String(owner?.owner)), bill:bill?.number,
      missingTariff:!tariff, missingOwner:!owner, mismatch:!!bill && String(bill.contractor) !== String(owner?.owner) });
  }
  row.days = Math.max(0, days(from,to));
  row.percent = percent(row.covered,row.days);
  return row;
}

export const coverage = report(async ({ start, end, filter, ownerIds, skip }) => {
  if (ownerIds) filter.ownershipHistory = { $elemMatch: { owner: { $in:ownerIds }, startDate:{ $lt:end },
    $or:[{endDate:null},{endDate:{$gt:start}}] } };
  filter.$and = [{ $or:[{contractStartDate:null},{contractStartDate:{$lt:end}}] },
    { $or:[{contractEndDate:null},{contractEndDate:{$gte:start}}] }];
  const contracts = await Contract.find(filter).select('contractNumber contractStartDate contractEndDate ownershipHistory area')
    .sort({contractNumber:1}).skip(skip).limit(limit).lean();
  const [total, users, tariffs, bills] = await Promise.all([
    Contract.countDocuments(filter),
    User.find({_id:{$in:contracts.flatMap(c=>(c.ownershipHistory ?? []).map(o=>o.owner))}}).select('name').lean(),
    ChargeTariff.find({deletedAt:null,effectiveFrom:{$lt:end},effectiveTo:{$gte:start}}).select('effectiveFrom effectiveTo').lean(),
    Bill.find({status:{$in:active},'lines.sourceId':{$in:contracts.map(c=>c._id)},'lines.charge':{$exists:true}})
      .select('number contractor lines.sourceId lines.charge.start lines.charge.end').lean(),
  ]);
  const names = new Map(users.map(u=>[String(u._id),u.name]));
  const rows = contracts.map(c=>coverageRow(c,bills.filter(b=>c._id.equals(b.lines[0].sourceId))
    .map(b=>({number:b.number,contractor:b.contractor,start:b.lines[0].charge.start,end:b.lines.at(-1).charge.end})),
  tariffs,start,end,names));
  return { rows,total };
});

function totals(rows) {
  const sum = key => rows.reduce((n,r)=>n+r[key],0);
  const net = sum('net'), paid = sum('paid');
  return { contracts:new Set(rows.map(r=>r.contract)).size, bills:new Set(rows.map(r=>r.number)).size,
    fixed:sum('fixed'), variable:sum('variable'), gross:sum('fixed')+sum('variable'), discount:sum('discount'),
    net, paid, balance:net-paid, overdue:sum('overdue'), percent:percent(paid,net) };
}

export function financialRows(bills, payments, contracts, { start, end, basis='period', kind, today }) {
  const allocations = new Map();
  for (const payment of payments) for (const a of payment.allocations) {
    const key = a.bill + '/' + a.line;
    if (!allocations.has(key)) allocations.set(key,[]);
    allocations.get(key).push({date:payment.receivedOn,amount:a.amount});
  }
  const rows = [];
  for (const bill of bills) for (const line of bill.lines) {
    const c = line.charge;
    if (!c || (kind && line.serviceCode !== 'charge-'+kind)) continue;
    const contract = contracts.get(String(line.sourceId));
    const receipts = allocations.get(bill._id + '/' + line._id) ?? [];
    const paid = receipts.reduce((n,r)=>n+r.amount,0);
    const base = { number:bill.number, contract:contract?.contractNumber, owner:bill.contractor?.name,
      former:String(contract?.user) !== String(bill.contractor?._id), batch:bill.batch, due:bill.dueOn,
      kind:line.serviceCode, issued:bill.issuedOn, start:c.start, end:add(c.end,-1), pending:paid !== line.paid };
    if (basis === 'received') {
      for (const r of receipts) if (r.date >= start && r.date < end)
        rows.push({...base,year:yearOf(r.date),received:r.date,paid:r.amount});
      continue;
    }
    const issue = basis === 'issued';
    if (issue && (bill.issuedOn < start || bill.issuedOn >= end)) continue;
    const stop = issue ? c.end : min(c.end,end);
    for (let a = issue ? c.start : max(c.start,start); a < stop;) {
      const year = yearOf(issue ? bill.issuedOn : a);
      const b = issue ? stop : min(stop,String(Number(year)+1).padStart(4,'0')+'-01-01');
      // Difference of cumulative shares keeps adjacent reports additive down to the rial.
      const share = amount => {
        if (a === c.start && b === c.end) return amount;
        const at = date => Number((BigInt(amount)*BigInt(days(c.start,date))*2n+BigInt(c.days))/(2n*BigInt(c.days)));
        return at(b)-at(a);
      };
      const collected = share(paid), discount = share(line.discount ?? 0);
      const net = collected + share(line.total - paid);
      const fixed = line.serviceCode === 'charge-fixed';
      rows.push({...base,year,start:a,end:add(b,-1),fixed:fixed ? net+discount : 0,variable:fixed ? 0 : net+discount,
        discount,net,paid:collected,balance:net-collected,overdue:bill.dueOn < today ? net-collected : 0});
      a = b;
    }
  }
  const summarize = list => basis === 'received' ? {paid:list.reduce((n,r)=>n+r.paid,0)} : totals(list);
  return { rows, summary:summarize(rows), annual:[...new Set(rows.map(r=>r.year))].sort()
    .map(year=>({year,...summarize(rows.filter(r=>r.year===year))})) };
}

export const financial = report(async q => {
  const today = tehranToday();
  const filter = { status:{$in:active}, 'lines.charge':{$exists:true} };
  if (q.status === 'overdue') Object.assign(filter,{status:{$in:['issued','partial']},dueOn:{$lt:today}});
  else if (q.status) filter.status = q.status;
  if (q.ownerIds) filter.contractor = {$in:q.ownerIds};
  if (q.batch) filter.batch = q.batch;
  if (q.contract) filter['lines.sourceId'] = {$in:await Contract.find(q.filter).distinct('_id')};
  if (q.basis === 'issued') filter.issuedOn = {$gte:q.start,$lt:q.end};
  else if (q.basis !== 'received') filter.lines = {$elemMatch:{'charge.start':{$lt:q.end},'charge.end':{$gt:q.start}}};
  else filter._id = {$in:await Payment.find({status:'approved',receivedOn:{$gte:q.start,$lt:q.end}}).distinct('allocations.bill')};
  const bills = await Bill.find(filter).sort({issuedOn:-1,_id:-1}).populate('contractor','name')
    .select('number contractor batch issuedOn dueOn lines').lean();
  const [payments, contracts] = await Promise.all([
    Payment.find({status:'approved','allocations.bill':{$in:bills.map(b=>b._id)}}).select('receivedOn allocations').lean(),
    Contract.find({_id:{$in:bills.map(b=>b.lines[0].sourceId)}}).select('contractNumber user').lean(),
  ]);
  const { rows, ...stats } = financialRows(bills,payments,new Map(contracts.map(c=>[String(c._id),c])),{...q,today});
  return { ...stats, total:rows.length, rows:rows.slice(q.skip,q.skip+limit) };
});
