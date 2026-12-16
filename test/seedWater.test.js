import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { seedWater } from '../src/seedWater.js';
import Street from '../src/models/Street.js';
import Contract from '../src/models/Contract.js';
import WaterSubscription from '../src/models/WaterSubscription.js';
import WaterReading from '../src/models/WaterReading.js';

test('water demo stages, anomalies and repeat runs', { skip: process.env.WATER_API_TEST !== '1' }, async t => {
  const db = 'water_demo_test_' + randomUUID().replaceAll('-', '');
  await mongoose.connect('mongodb://127.0.0.1:' + (process.env.WATER_TEST_PORT || 27017) + '/' + db);
  t.after(async () => {
    try {
      if (mongoose.connection.name === db) await mongoose.connection.dropDatabase();
    } finally { await mongoose.disconnect(); }
  });
  await seedWater('routes');
  assert.equal(await Street.countDocuments(), 3);
  assert.equal(await Contract.countDocuments(), 19);
  await seedWater('subscriptions');
  assert.equal(await WaterSubscription.countDocuments(), 16);
  assert.equal(await WaterSubscription.countDocuments({ contracts: { $size: 3 } }), 1);
  await seedWater();
  const count = await WaterReading.countDocuments();
  assert.equal(count, 198);
  assert.equal(await WaterReading.countDocuments({ hasPhoto: true }), 2);
  assert.equal(await WaterReading.countDocuments({ 'assessment.consumption': 0 }), 1);
  assert.equal(await WaterReading.countDocuments({ 'assessment.alerts.0': { $exists: true }, review: null }), 3);
  assert.equal(await WaterReading.countDocuments({ cancelled: true }), 1);
  assert.equal(await WaterReading.countDocuments({ isEstimated: true }), 1);
  assert.equal((await WaterSubscription.distinct('latestMeterStatus')).length, 6);
  const branch = await WaterSubscription.findOne({ contracts: { $size: 3 } });
  branch.readingOrder = 99;
  await branch.save();
  await seedWater();
  assert.equal(await WaterReading.countDocuments(), count);
  assert.equal((await WaterSubscription.findById(branch._id)).readingOrder, 99);
});
