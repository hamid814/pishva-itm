import WaterSubscription from '../models/WaterSubscription.js';
import Contract from '../models/Contract.js';
import Street from '../models/Street.js';
import { isId, tehranToday } from '../utils/subscriptionFields.js';

export function equipmentReport(branches, contracts, street) {
  const linked = new Set();
  const sizes = new Map();
  const totals = { branches: 0, shared: 0, unserved: 0, connected: 0, disconnected: 0, unknown: 0,
    smart: 0, normal: 0, valve: 0, missing: 0, damaged: 0, illegal: 0 };
  for (const branch of branches) {
    for (const id of branch.contracts) linked.add(String(id));
    if (street && String(branch.street) !== street) continue;
    totals.branches++;
    if (branch.contracts.length > 1) totals.shared++;
    totals[branch.connectionStatus ?? 'unknown']++;
    sizes.set(branch.branchSize, (sizes.get(branch.branchSize) ?? 0) + 1);
    const status = branch.latestMeterStatus;
    if (status === 'illegal-connection') totals.illegal++;
    if (status === 'damaged') totals.damaged++;
    if (!branch.meterType || status === 'missing') totals.missing++;
    else {
      totals[branch.meterType]++;
      if (branch.meterType === 'smart' && branch.hasShutoffValve) totals.valve++;
    }
  }
  totals.unserved = contracts.filter(c => !linked.has(String(c._id))).length;
  return { totals, sizes: [...sizes].sort(([a], [b]) => a - b).map(([size, count]) => ({ size, count })) };
}

export async function waterOverview(req, res) {
  const { street } = req.query;
  if (street !== undefined && !isId(street)) return res.status(400).json({ message: 'خیابان معتبر نیست.' });
  const streets = await Street.find().select('name').sort({ readingOrder: 1, name: 1 }).lean();
  const selected = street && streets.find(s => s._id.equals(street));
  if (street && !selected) return res.status(404).json({ message: 'خیابان پیدا نشد.' });
  const [branches, contracts] = await Promise.all([
    WaterSubscription.find().select('street contracts branchSize meterType hasShutoffValve latestMeterStatus connectionHistory.date connectionHistory.status'),
    Contract.find(street ? { street } : {}).select('_id').lean(),
  ]);
  res.set('Cache-Control', 'no-store').json({ streets, today: tehranToday(),
    ...equipmentReport(branches, contracts, selected?._id.toString()) });
}
