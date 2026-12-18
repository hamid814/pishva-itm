import { createHash, randomBytes } from 'node:crypto';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import sharp from 'sharp';
import Role from './models/Role.js';
import User from './models/User.js';
import Street from './models/Street.js';
import Contract from './models/Contract.js';
import WaterSubscription from './models/WaterSubscription.js';
import WaterReading from './models/WaterReading.js';
import WaterTariff from './models/WaterTariff.js';
import SystemSettings from './models/SystemSettings.js';
import { seedServices } from './seedServices.js';
import { waterCost } from './utils/waterCost.js';
import { parseDate, tehranToday } from './utils/subscriptionFields.js';
import { defaultRoles } from './rbac.js';
import { createAccount } from './utils/contracts.js';
import { seedNationalId } from './utils/seedNationalId.js';
import { formatJalaliDate } from './utils/date.js';
import { assessReading, averages } from './utils/waterConsumption.js';

const key = (type, index) => createHash('sha256').update('water-demo-v1/' + type + '/' + index).digest('hex').slice(0, 24);
const streetNames = ['صنعت', 'تولید', 'کارآفرین'];
const names = ['سپهر', 'آبتین', 'پارس', 'نوین', 'بهاران', 'پویا', 'آریا', 'فراز', 'البرز',
  'پیشرو', 'تابان', 'افق', 'دنا', 'آرمان', 'پرتو', 'مهر', 'توسعه'];
const streetId = i => key('street', i < 11 ? 0 : i < 14 ? 1 : 2);
const reader = key('staff', 0);
const reviewer = key('staff', 1);
const number = i => 970001 + i;
function ago(days, base = new Date()) {
  const d = new Date(base);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - days);
  return d;
}

async function account(id, index, name, role, contracts) {
  if (await User.exists({ _id: id })) return;
  const password = role === 'meterreader' && process.env.SEED_USER_PASSWORD || randomBytes(24).toString('base64url');
  await createAccount({
    _id: id, role, password, name, phoneNumber: String(9977100000 + index).padStart(11, '0'),
    naturalOrLegal: 'natural', nationalId: seedNationalId(70000 + index),
    isActive: role !== 'admin', isFirstLogin: role !== 'meterreader',
  }, contracts);
  if (role === 'meterreader' && !process.env.SEED_USER_PASSWORD && process.stdout.isTTY) {
    console.log('Demo meter reader (09977100000), generated password:', password);
  }
}

async function ensureRoles() {
  for (const code of ['contractor', 'meterreader', 'admin']) {
    if (!await Role.exists({ code })) await Role.create(defaultRoles.find(role => role.code === code));
  }
}

export async function seedWaterRoutes() {
  await ensureRoles();
  for (const [i, name] of streetNames.entries()) {
    const _id = key('street', i);
    if (!await Street.exists({ _id })) await Street.create({ _id, name: name + ' (نمونه آب)', readingOrder: 101 + i });
  }
  await account(reader, 0, 'مأمور نمونه آب', 'meterreader');
  await account(reviewer, 1, 'بازبین نمونه آب', 'admin');
  for (const [i, name] of names.entries()) {
    const street = streetId(i);
    const contracts = (i === 0 ? [number(i), 970101, 970102] : [number(i)]).map((contractNumber, j) => ({
      contractNumber, street, plateNumber: String(100 + i * 3 + j), area: 500 + i * 120,
      businessType: ['فلزی', 'بسته‌بندی', 'غذایی'][i % 3], contractStartDate: '1400-01-01',
    }));
    await account(key('owner', i), i + 2, 'نمونه آب ' + name, 'contractor', contracts);
  }
}

export async function seedWaterSubscriptions() {
  for (let i = 0; i < 16; i++) {
    const _id = key('branch', i);
    if (await WaterSubscription.exists({ _id })) continue;
    const contracts = await Contract.find({ user: key('owner', i),
      contractNumber: { $in: i === 0 ? [970001, 970101, 970102] : [number(i)] } }).distinct('_id');
    if (contracts.length !== (i === 0 ? 3 : 1)) throw new Error('Missing demo contract ' + number(i));
    const smart = i % 3 !== 2 && i !== 6;
    const connectionHistory = [{ status: 'connected', date: ago(550), createdBy: reviewer }];
    if (i === 0 || i === 8) connectionHistory.push({
      status: 'disconnected', date: ago(25), createdBy: reviewer, description: 'تعمیر خط انتقال',
    });
    if (i === 0) connectionHistory.push({ status: 'connected', date: ago(23), createdBy: reviewer });
    await WaterSubscription.create({
      _id, contracts, street: streetId(i), readingOrder: i < 11 ? i + 1 : i < 14 ? i - 10 : i - 13,
      branchSize: [0.5, 0.5, 0.75, 1, 1.5, 2][i % 6], connectionHistory,
      meterType: i === 6 ? undefined : smart ? 'smart' : 'normal',
      meterSerialNumber: i === 6 ? undefined : 'DEMO-' + number(i),
      meterInstallationDate: i === 6 ? undefined : ago(550),
      hasShutoffValve: smart ? i % 2 === 0 : null,
      events: [{ date: ago(550), description: 'واگذاری انشعاب نمونه' },
        { date: ago(30), description: i === 6 ? 'در انتظار نصب کنتور' : 'بازدید دوره‌ای و بررسی پلمب' }],
    });
  }
}

async function meterImage(value) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="320">
    <rect width="640" height="320" fill="#134462"/>
    <rect x="55" y="80" width="530" height="160" rx="14" fill="#17212b" stroke="#90cfe0" stroke-width="6"/>
    <g fill="white" text-anchor="middle" font-family="monospace">
      <text x="320" y="52" font-size="26">DEMO WATER METER</text>
      <text x="320" y="192" font-size="94">${String(value).padStart(7, '0')}</text>
      <text x="320" y="290" font-size="26">m³</text>
    </g></svg>`;
  return sharp(Buffer.from(svg)).jpeg().toBuffer();
}

async function visits(i, branch) {
  const rows = [];
  const history = [];
  const base = branch.createdAt;
  const add = (days, data) => {
    const readingDate = ago(days, base);
    const row = { _id: key('visit-' + i, rows.length), subscription: branch._id,
      readingDate, createdAt: readingDate, createdBy: reader, status: 'normal', ...data };
    if (row.value != null) {
      row.assessment = assessReading(history, row);
      if (row.assessment?.consumption === 0) row.status = 'damaged';
      history.push(row);
    }
    rows.push(row);
    return row;
  };
  if (i !== 6) {
    let value = 1000 + 100 * i;
    const intervals = [490, 449, 411, 372, 333, 298, 256, 220, 181, 149, 110, 75, 38];
    for (const [j, days] of intervals.entries()) {
      if (j) value += (intervals[j - 1] - days) * (8 + Math.floor(j / 5));
      add(days, { value });
    }
  }
  const status = { 3: 'damaged', 4: 'unread', 5: 'inaccessible', 6: 'missing', 7: 'illegal-connection' }[i];
  if (status) {
    add(8, { status, ...(i === 3 ? { isEstimated: true, estimatedConsumption: 260,
      description: 'خرابی کنتور و ثبت مصرف علی‌الحساب', createdBy: reviewer } : {}) });
  } else {
    const daily = { 0: 24, 1: 2, 2: 0, 9: 25, 10: 1 }[i] ?? 10;
    const value = history.at(-1).value + 30 * daily;
    const row = add(8, { value });
    if (i === 0 || i === 9) {
      row.hasPhoto = true;
      row.photo = await meterImage(value);
    }
    if (i === 9 || i === 10) row.review = {
      decision: i === 9 ? 'confirmed' : 'dismissed', reviewedBy: reviewer, reviewedAt: ago(7, base),
      note: i === 9 ? 'افزایش مصرف تأیید شد' : 'کاهش مصرف به دلیل تعطیلی موقت',
    };
    if (i === 11) row.createdAt = base;
    if (i === 12 || i === 13) {
      const cancel = i === 13;
      const item = cancel ? add(5, { cancelled: true, status: 'inaccessible' }) : row;
      const before = { readingDate: formatJalaliDate(item.readingDate), status: item.status,
        value: cancel ? null : value + 100 };
      item.changes = [{ action: cancel ? 'cancel' : 'edit', actor: reviewer, at: ago(4, base),
        reason: cancel ? 'ثبت تکراری برگه نمونه' : undefined,
        before, after: cancel ? { ...before, value: null, cancelled: true } : { ...before, value } }];
    }
  }
  return { rows, history };
}

export async function seedWaterReadings() {
  // Leave the final subscription empty for testing the first visit.
  for (let i = 0; i < 15; i++) {
    const branch = await WaterSubscription.findById(key('branch', i));
    if (!branch) throw new Error('Missing demo subscription ' + number(i));
    if (await WaterReading.exists({ subscription: branch._id })) continue;
    const { rows, history } = await visits(i, branch);
    const last = rows.filter(r => !r.cancelled).at(-1);
    const numeric = history.at(-1);
    await WaterReading.insertMany(rows);
    branch.set({ ...averages(history), latestReading: numeric?.value, latestReadingAt: numeric?.readingDate,
      latestMeterStatus: last.status, latestMeterStatusAt: last.readingDate });
    await branch.save();
  }
}

async function seedBillingReadings() {
  const { minDays = 0, minAmount = 0 } =
    (await SystemSettings.findById('system').select('waterBilling').lean())?.waterBilling ?? {};
  const end = tehranToday();
  const last = parseDate(end);
  const preferred = ago(Math.max(35, minDays + 1), last);
  if (!Number.isFinite(preferred.getTime())) throw new Error('حداقل فاصله قرائت‌ها معتبر نیست.');
  const tariffs = await WaterTariff.find().sort({ effectiveFrom: 1 }).lean();
  const earliest = tariffs[0]?.effectiveFrom ?? '1400-01-01';
  const first = preferred < parseDate(earliest) ? parseDate(earliest) : preferred;
  const start = formatJalaliDate(first);
  if (first > ago(Math.max(1, minDays), last)) {
    throw new Error('فاصله اولین تعرفه تا امروز برای دو قرائت و صدور هوشمند کافی نیست.');
  }
  await ensureRoles();
  await account(reader, 0, 'مأمور نمونه آب', 'meterreader');
  await account(reviewer, 1, 'بازبین نمونه آب', 'admin');
  await seedServices();
  if (!tariffs.length) {
    tariffs.push(await WaterTariff.create({ title: 'تعرفه نمونه آب', effectiveFrom: '1400-01-01',
      waterRate: 285000, monthlyFixedFee: 2500000, vatRate: 10, createdBy: reviewer }));
  }
  let volume = 350;
  while (waterCost(start, end, volume, tariffs).total < Math.max(1, minAmount)) {
    volume *= 2;
    if (volume > 1000000) throw new Error('با تعرفه فعلی رسیدن به حداقل مبلغ صدور هوشمند ممکن نیست.');
  }

  // Each run gets a separate street and contracts so even same-day reruns can be billed.
  const { batch, street, name, base } = await availableBillingBatch();
  await Street.create({ _id: street, name, readingOrder: 200 + batch });
  for (let i = 0; i < 10; i++) {
    const contractNumber = base + i;
    const owner = key('billing-owner', contractNumber);
    await account(owner, 10000 + contractNumber - 980001, name + ' ' + names[i], 'contractor', [{
      contractNumber, street, plateNumber: String(i + 1), area: 500 + i * 50,
      businessType: 'صنعتی', contractStartDate: '1400-01-01',
    }]);
    const contract = await Contract.findOne({ user: owner, contractNumber }).orFail();
    const installed = ago(1, first);
    const initial = 1000 + i * 100;
    const rows = [first, last].map((readingDate, j) => ({
      subscription: key('billing-branch', contractNumber), readingDate,
      value: initial + j * (volume + i * 10), status: 'normal', createdBy: reader,
    }));
    rows[1].assessment = assessReading([rows[0]], rows[1]);
    await WaterSubscription.create({
      _id: rows[0].subscription, contracts: [contract._id], street, readingOrder: i + 1,
      branchSize: 0.5, meterType: i < 5 ? 'smart' : 'normal', meterSerialNumber: 'DEMO-' + contractNumber,
      meterInstallationDate: installed, hasShutoffValve: i < 5 ? true : null,
      connectionHistory: [{ status: 'connected', date: installed, createdBy: reviewer }],
      ...averages(rows), latestReading: rows[1].value, latestReadingAt: last,
      latestMeterStatus: 'normal', latestMeterStatusAt: last,
    });
    await WaterReading.insertMany(rows);
  }
  console.log(name, '| قراردادها', base, 'تا', base + 9, '| دوره', start, 'تا', end);
}

async function availableBillingBatch() {
  // Keep 980001 reserved for seedFinance, even if the finance seed runs later.
  for (let batch = 1; ; batch++) {
    const street = key('billing-street', batch);
    const name = 'نمونه صدور قبض ' + batch;
    if (await Street.exists({ $or: [{ _id: street }, { name }] })) continue;
    const base = 990001 + (batch - 1) * 10;
    const numbers = Array.from({ length: 10 }, (_, i) => base + i);
    const filter = { contractNumber: { $in: numbers } };
    const [existing, legacy, branch] = await Promise.all([
      Contract.exists(filter),
      User.collection.findOne(filter, { projection: { _id: 1 } }),
      WaterSubscription.exists({ _id: { $in: numbers.map(n => key('billing-branch', n)) } }),
    ]);
    if (!existing && !legacy && !branch) return { batch, street, name, base };
  }
}

export async function seedWater(stage = 'readings') {
  if (stage === 'billing') return seedBillingReadings();
  const stages = { routes: seedWaterRoutes, subscriptions: seedWaterSubscriptions, readings: seedWaterReadings };
  if (!Object.hasOwn(stages, stage)) throw new Error('Unknown water seed stage');
  for (const [name, run] of Object.entries(stages)) {
    await run();
    if (stage === name) break;
  }
}

if (import.meta.main) {
  dotenv.config({ path: './config/config.env' });
  try {
    if (process.env.NODE_ENV === 'production') throw new Error('Demo data is disabled in production');
    await mongoose.connect(process.env.MONGO_URI || process.env.MONGODB_URI);
    await seedWater(process.argv[2]);
    console.log('Water demo ready:', process.argv[2] || 'readings');
  } finally {
    await mongoose.disconnect();
  }
}
