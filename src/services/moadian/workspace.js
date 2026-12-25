import { normalizeDigits } from '../../utils/normalize.js';
const states = ['draft','numbered','sepidar','accepted','pending','unknown','rejected','cancelled'];
export function listOptions(query) {
  const { page='1', q='', from='', to='', status='', history='0' } = query;
  if (![page,q,from,to,status,history].every(v => typeof v === 'string') ||
      !/^[1-9]\d{0,6}$/.test(page) || q.length > 100 || !['0','1'].includes(history) ||
      (status && !states.includes(status))) return null;
  const dates = [from,to].map(s => normalizeDigits(s.trim()).replaceAll('/','-'));
  if (dates.some(s => s && !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s)) ||
      (dates[0] && dates[1] && dates[0] > dates[1])) return null;
  return { page:Number(page), limit:20, q:normalizeDigits(q.trim()), from:dates[0], to:dates[1],
    status, history:history === '1' };
}

// Work from invoices, not attempts. A retry or repeated inquiry must not duplicate sales.
export function listPipeline(companyId, opts, bills, submissions, manual) {
  const { from, to, page, limit, q, status, history } = opts;
  const match = { companyId };
  if (from || to) match.issuedOn = { ...(from && { $gte:from }), ...(to && { $lte:to }) };
  const filter = {};
  if (q) {
    const literal = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = ['number','buyer','buyerId','allocation.taxid','attempt.reference','attempt.uid','attempt.errorCode']
      .map(k => ({ [k]:{ $regex:literal, $options:'i' } }));
  }
  if (history) filter['attempt._id'] = { $exists:true };
  if (status) filter.state = status;
  return [
    { $match:match },
    ...(manual ? [{ $unionWith:{ coll:manual, pipeline:[{ $match:match }] } }] : []),
    { $project:{ source:1, 'allocation.taxid':1, buyer:1, buyerId:1, number:1, issuedOn:1, total:1, tax:1, createdAt:1, bill:1, sentViaSepidar:1 } },
    { $lookup:{ from:submissions, let:{ doc:'$_id' }, pipeline:[
      { $match:{ companyId, $expr:{ $eq:['$invoice','$$doc'] } } },
      { $sort:{ createdAt:-1, _id:-1 } }, { $limit:1 },
      { $project:{ status:1, reference:1, errorCode:1, uid:1, updatedAt:1 } },
    ], as:'attempts' } },
    { $lookup:{ from:bills, let:{ source:'$bill' }, pipeline:[
      { $match:{ $expr:{ $eq:['$_id','$$source'] }, status:{ $in:['issued','paid','partial'] },
        settledBy:null, settlementOf:null } }, { $project:{ _id:1 } },
    ], as:'validBills' } },
    { $set:{ attempt:{ $arrayElemAt:['$attempts',0] } } },
    { $set:{ state:{ $switch:{ branches:[
      { case:{ $gt:[{ $size:'$attempts' },0] }, then:{ $ifNull:['$attempt.status','unknown'] } },
      { case:'$sentViaSepidar', then:'sepidar' },
      { case:{ $and:[{ $ne:[{ $ifNull:['$source','bill'] },'manual'] }, { $eq:[{ $size:'$validBills' },0] }] }, then:'cancelled' },
      { case:{$ne:[{$ifNull:['$allocation.taxid',null]},null]}, then:'numbered' },
    ], default:'draft' } } } },
    { $match:filter },
    { $facet:{
      count:[{ $count:'value' }],
      stats:[{ $group:{ _id:'$state', count:{ $sum:1 }, amount:{ $sum:{ $toDecimal:'$total' } }, tax:{ $sum:{ $toDecimal:'$tax' } } } },
        { $set:{ amount:{ $toString:'$amount' }, tax:{ $toString:'$tax' } } }],
      rows:[{ $sort:history ? { 'attempt.updatedAt':-1, _id:-1 } : { createdAt:-1, _id:-1 } },
        { $skip:(page-1)*limit }, { $limit:limit },
        { $project:{ buyerId:0, validBills:0, attempts:0, bill:0 } }],
    } },
  ];
}
