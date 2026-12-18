import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import Street from '../src/models/Street.js';
import Contract from '../src/models/Contract.js';
import User from '../src/models/User.js';
import mongoose from 'mongoose';
import { seedWater } from '../src/seedWater.js';
import { previewSmart, issueSmart } from '../src/controllers/smartBillController.js';
import { calculateBill } from '../src/controllers/waterBillController.js';
import { tehranToday } from '../src/utils/subscriptionFields.js';
import Bill from '../src/models/Bill.js';
import WaterSubscription from '../src/models/WaterSubscription.js';
import WaterReading from '../src/models/WaterReading.js';
import SystemSettings from '../src/models/SystemSettings.js';

test('billing seed supports smart and manual issuance and a fresh second batch', {
  skip: process.env.WATER_API_TEST !== '1',
}, async t => {
  const db = 'billing_seed_test_' + randomUUID().replaceAll('-', '');
  await mongoose.connect('mongodb://127.0.0.1:' + (process.env.WATER_TEST_PORT || 27017) + '/' + db);
  t.after(async () => {
    try {
      if (mongoose.connection.name === db) await mongoose.connection.dropDatabase();
    } finally { await mongoose.disconnect(); }
  });
  await SystemSettings.create({ waterBilling: { minDays: 45, minAmount: 150000000 } });
  const street = createHash('sha256').update('water-demo-v1/billing-street/1').digest('hex').slice(0, 24);
  await Street.create({ _id: street, name: 'نمونه صدور قبض 1', readingOrder: 201 });
  await Contract.collection.insertMany([{ contractNumber: 980001 }, { contractNumber: 990018 }]);
  await User.collection.insertOne({ contractNumber: 990025 });
  await seedWater('billing');
  assert.equal(await Contract.countDocuments({ contractNumber: { $gte: 990031, $lte: 990040 } }), 10);
  assert.equal(await Street.countDocuments(), 2);
  assert.equal(await Bill.countDocuments(), 0);
  const branches = await WaterSubscription.find().sort({ readingOrder: 1 });
  assert.equal(branches.length, 10);
  const dueOn = tehranToday();
  const user = { _id: new mongoose.Types.ObjectId() };
  const res = { json(data) { return data.results; } };
  const items = branches.map(b => ({ id: b.id }));
  const previews = await previewSmart({ user, body: { items, dueOn } }, res);
  for (const row of previews) assert.ok(row.token, row.message);
  const [issued] = await issueSmart({ user, body: { items: [previews[0]], dueOn } }, res);
  assert.ok(issued.number, issued.message);
  const id = branches[9].id;
  const [a, b] = await WaterReading.find({ subscription: id }).sort({ readingDate: 1 });
  const input = { fromReading: a.id, toReading: b.id, dueOn };
  const preview = await calculateBill(id, user._id, input, false);
  const manual = await calculateBill(id, user._id, { ...input, token: preview.body.token }, true);
  assert.equal(manual.status, 201, manual.body.message);
  await seedWater('billing');
  assert.equal(await WaterReading.countDocuments(), 40);
  assert.equal(await Bill.countDocuments(), 2);
});
