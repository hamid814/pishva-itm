import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { seedFinance } from '../src/seedFinance.js';
import Payment from '../src/models/Payment.js';
import Bill from '../src/models/Bill.js';

test('finance demo seeds each flow independently and preserves changes', {
  skip: process.env.WATER_API_TEST !== '1',
}, async t => {
  const name = 'finance_test_' + randomUUID().replaceAll('-', '');
  await mongoose.connect('mongodb://127.0.0.1:' + (process.env.WATER_TEST_PORT || 27017) + '/' + name);
  t.after(async () => {
    try { if (mongoose.connection.name === name) await mongoose.connection.dropDatabase(); }
    finally { await mongoose.disconnect(); }
  });
  await seedFinance('cheques');
  assert.equal(await Payment.countDocuments(), 2);
  assert.equal((await Bill.findOne({ number: 'DEMO-CHEQUES' })).paid, 18000000);
  await seedFinance('receipts');
  const pending = await Payment.find({ status: 'review' }).select('+receiptPhoto');
  assert.equal(pending.length, 2);
  assert.equal((await sharp(pending[0].receiptPhoto).metadata()).format, 'jpeg');
  await Payment.updateOne({ _id: pending[0]._id }, { $set: { status: 'rejected' } });
  await seedFinance();
  assert.equal(await Payment.countDocuments(), 7);
  assert.equal(await Payment.countDocuments({ status: 'review' }), 1);
  assert.equal(await Bill.countDocuments(), 2);
  assert.equal((await Bill.findOne({ number: 'DEMO-CHEQUES' })).paid, 18000000);
});
