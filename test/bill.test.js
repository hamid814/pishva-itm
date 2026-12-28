import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import Bill from '../src/models/Bill.js';
import Service from '../src/models/Service.js';
import Contract from '../src/models/Contract.js';
import Street from '../src/models/Street.js';
import WaterSubscription from '../src/models/WaterSubscription.js';
import WaterReading from '../src/models/WaterReading.js';
import WaterTariff from '../src/models/WaterTariff.js';
import { seedServices } from '../src/seedServices.js';
import { parseDate } from '../src/utils/subscriptionFields.js';

test('estimated water uses the recorded volume and only the latest actual baseline', async t => {
  const id = () => new mongoose.Types.ObjectId();
  const start = { _id: id(), value: 100, readingDate: parseDate('1404-01-01') };
  const end = { _id: id(), isEstimated: true, estimatedConsumption: 50, readingDate: parseDate('1404-02-01') };
  const query = rows => ({ sort() { return this; }, lean: async () => rows });
  t.mock.method(WaterReading, 'find', () => query([start, end]));
  const exists = t.mock.method(WaterReading, 'exists', async () => null);
  t.mock.method(WaterTariff, 'find', () => query([{ _id: id(), effectiveFrom: '1404-01-01',
    waterRate: 285000, monthlyFixedFee: 2500000, vatRate: 10 }]));
  t.mock.method(Service, 'find', () => query(['water', 'water-fee'].map(code => ({ code, _id: id() }))));
  const calculate = () => Bill.waterLines(id(), start._id, end._id);
  const lines = await calculate();
  assert.ok(lines.every(line => line.water.isEstimated));
  assert.deepEqual(lines.map(line => line.amount), [14250000, 2500000]);
  assert.equal(lines.reduce((sum, line) => sum + line.tax, 0), 1675000);
  exists.mock.mockImplementation(async () => ({ _id: id() }));
  await assert.rejects(calculate, /آخرین قرائت واقعی/);
});

test('settlement credits original usage, fee and VAT exactly once', async t => {
  const id = () => new mongoose.Types.ObjectId();
  const sourceId = id(), tariff = id(), fromReading = id(), toReading = id();
  const services = ['water', 'water-fee'].map(code => ({
    _id: id(), code, title: code, unit: 'unit', sourceType: 'WaterSubscription',
  }));
  const query = value => ({ select() { return this; }, lean: async () => value });
  t.mock.method(Service, 'find', () => query(services));
  t.mock.method(WaterSubscription, 'find', () => query([{ _id: sourceId, contracts: [id()] }]));
  t.mock.method(Contract, 'countDocuments', async () => 1);
  const water = { fromReading, toReading, tariff, start: '1404-01-01', end: '1404-03-01',
    days: 62, vatRate: 10, isEstimated: false };
  const old = services.map(({ code }, i) => ({ sourceId, serviceCode: code,
    water: { ...water, end: '1404-02-01', isEstimated: true },
    amount: i ? 2500000 : 31350000, tax: i ? 250000 : 3135000 }));
  t.mock.method(Bill, 'findOne', () => query({ number: 'B-1', lines: old }));
  for (const volume of [200, 110, 50]) {
    const lines = services.map(({ _id }, i) => {
      const rate = i ? 2500000 : 285000, quantity = i ? 2 : volume;
      return { sourceId, service: _id, water, quantity, rate, amount: rate * quantity, tax: rate * quantity / 10 };
    });
    const stub = t.mock.method(Bill, 'waterLines', async () => lines);
    const bill = new Bill({ lines, issuedBy: id(), contractor: id(), settlementOf: id(), status: 'issued',
      issuedOn: '1404-03-01', dueOn: '1404-03-02' });
    await bill.validate();
    await bill.validate();
    assert.equal(bill.number, undefined);
    const net = (volume - 110) * 285000 + 2500000;
    assert.equal(bill.total, net + net / 10);
    assert.equal(bill.outstanding(), bill.total);
    assert.equal(bill.isOverdue('1404-03-03'), net > 0);
    stub.mock.restore();
  }
});

test('independent and combined bills preserve water totals and isolate payments', {
  skip: process.env.WATER_API_TEST !== '1',
}, async t => {
  const db = 'bill_test_' + randomUUID().replaceAll('-', '');
  await mongoose.connect('mongodb://127.0.0.1:' + (process.env.WATER_TEST_PORT || 27017) + '/' + db);
  t.after(async () => {
    try {
      if (mongoose.connection.name === db) await mongoose.connection.dropDatabase();
    } finally { await mongoose.disconnect(); }
  });
  await Bill.init();
  const legacyService = await Service.create({ code: 'charge', title: 'قدیمی', unit: 'مترمربع', sourceType: 'Contract' });
  await seedServices();
  await seedServices();
  assert.equal(await Service.countDocuments(), 8);
  assert.equal((await Service.findById(legacyService._id)).isActive, false);
  assert.equal(await Service.countDocuments({ code: { $in: ['charge-fixed', 'charge-variable'] },
    isActive: true, sourceType: 'Contract' }), 2);
  const contractor = new mongoose.Types.ObjectId();
  const issuedBy = new mongoose.Types.ObjectId();
  const street = await Street.create({ name: 'نمونه', readingOrder: 1 });
  const contracts = await Contract.create([1, 2].map(contractNumber =>
    ({ contractNumber, area: 100, user: contractor })));
  const branch = await WaterSubscription.create({ contracts: contracts.map(c => c._id),
    street: street._id, branchSize: 0.5, readingOrder: 1 });
  const visits = await WaterReading.create(['1403-12-01', '1404-01-01'].map((day, i) => ({
    subscription: branch._id, readingDate: parseDate(day), value: 100 * i, status: 'normal', createdBy: issuedBy,
  })));
  await WaterTariff.create({ title: 'نمونه', effectiveFrom: '1403-01-01', waterRate: 285000,
    monthlyFixedFee: 2500000, vatRate: 10, createdBy: issuedBy });
  const water = await Bill.waterLines(branch._id, visits[0]._id, visits[1]._id);
  const charge = { service: (await Service.create({ code: 'other', title: 'خدمت آزمایشی',
    unit: 'مترمربع', sourceType: 'Contract' }))._id,
    sourceId: contracts[0]._id, quantity: 100, rate: 10000, amount: 1000000 };
  const header = { issuedBy, contractor, issuedOn: '1404-01-01', dueOn: '1404-01-10', previousBalance: 9999 };
  const draft = await Bill.create({ contractor, createdBy: issuedBy, lines: water });
  assert.equal(draft.number, undefined);
  assert.equal(draft.lines.length, 2);
  assert.equal(draft.lines[1].contracts.length, 2);
  assert.equal(draft.total, 34100000);
  await assert.rejects(Bill.create({ ...header, status: 'issued', lines: [...water, ...water] }), /تعرفه/);
  await assert.rejects(Bill.create({ ...header, status: 'issued', lines: [{ ...water[0], amount: 1 }, water[1]] }), /تعرفه/);
  assert.equal(await Bill.waterDebt(contractor), 0);
  await assert.rejects(Bill.create({ ...header, status: 'issued', contractor: issuedBy, lines: [charge] }));
  await assert.rejects(Bill.create({ ...header, lines: [] }));
  await assert.rejects(Bill.create({ ...header, status: 'issued', lines: [charge], dueOn: '1403-01-01' }));
  const bill = await Bill.create({ ...header, lines: [...water, charge], status: 'issued' });
  assert.equal(bill.number, '1404-00001');
  assert.equal(bill.total, 35100000);
  assert.equal(bill.isOverdue('1404-01-10'), false);
  assert.equal(bill.isOverdue('1404-01-11'), true);
  bill.lines[2].paid = 1000000;
  await bill.save();
  assert.equal(bill.status, 'partial');
  assert.equal(await Bill.waterDebt(contractor), 34100000);
  const saved = await Bill.findById(bill._id);
  saved.lines[0].paid = 500000;
  await saved.save();
  assert.equal(await Bill.waterDebt(contractor), 33600000);
  saved.lines[1].paid = saved.lines[1].total + 1;
  await assert.rejects(saved.save());
  saved.lines[1].paid = 0;
  saved.lines[0].amount++;
  await assert.rejects(saved.save());
  const separate = await Bill.create({ ...header, status: 'issued', lines: [charge] });
  assert.equal(separate.number, '1404-00002');
  separate.status = 'cancelled';
  await assert.rejects(separate.save());
  separate.cancellation = { reason: 'اشتباه', at: new Date(), by: issuedBy };
  await separate.save();
  assert.equal(separate.outstanding(), 0);
  const next = { ...header, issuedOn: '۱۴۰۵-۰۱-۰۱', dueOn: '1405-01-10', status: 'issued', lines: [charge] };
  const batch = await Promise.all(Array.from({ length: 12 }, (_, i) =>
    Bill.create({ ...next, issuance: i % 2 ? 'smart' : 'manual' })));
  assert.deepEqual(batch.map(b => b.number).sort(),
    batch.map((_, i) => '1405-' + String(i + 1).padStart(5, '0')));
  const legacy = await Bill.create({ ...next, number: 'B-8F3A92C14D67E501' });
  legacy.lines[0].paid = 1;
  await legacy.save();
  assert.equal((await Bill.findById(legacy._id)).number, 'B-8F3A92C14D67E501');
  assert.equal((await Bill.create(next)).number, '1405-00013');
});
