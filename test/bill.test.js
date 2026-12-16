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
  await seedServices();
  await seedServices();
  assert.equal(await Service.countDocuments(), 6);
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
  const charge = { service: (await Service.findOne({ code: 'charge' }))._id,
    sourceId: contracts[0]._id, quantity: 100, rate: 10000, amount: 1000000 };
  const header = { issuedBy, contractor, issuedOn: '1404-01-01', dueOn: '1404-01-10', previousBalance: 9999 };
  const draft = await Bill.create({ ...header, lines: water });
  assert.equal(draft.lines.length, 2);
  assert.equal(draft.lines[1].contracts.length, 2);
  assert.equal(draft.total, 34100000);
  await assert.rejects(Bill.create({ ...header, lines: [...water, ...water] }), /تعرفه/);
  await assert.rejects(Bill.create({ ...header, lines: [{ ...water[0], amount: 1 }, water[1]] }), /تعرفه/);
  assert.equal(await Bill.waterDebt(contractor), 0);
  await assert.rejects(Bill.create({ ...header, contractor: issuedBy, lines: [charge] }));
  await assert.rejects(Bill.create({ ...header, lines: [] }));
  await assert.rejects(Bill.create({ ...header, lines: [charge], dueOn: '1403-01-01' }));
  const bill = await Bill.create({ ...header, lines: [...water, charge], status: 'issued' });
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
  separate.status = 'cancelled';
  await assert.rejects(separate.save());
  separate.cancellation = { reason: 'اشتباه', at: new Date(), by: issuedBy };
  await separate.save();
  assert.equal(separate.outstanding(), 0);
});
