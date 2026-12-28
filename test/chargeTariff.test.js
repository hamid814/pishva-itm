import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import ChargeTariff from '../src/models/ChargeTariff.js';
import Bill from '../src/models/Bill.js';
import '../src/models/User.js';
import { changeChargeTariff, listChargeTariffs } from '../src/controllers/chargeTariffController.js';
import { getSettings, saveChargeSettings, defaultDueOn } from '../src/controllers/systemSettingsController.js';

const user = { _id: new mongoose.Types.ObjectId() };
const input = { title: 'سالانه', effectiveFrom: '۱۴۰۳-۰۱-۰۱', effectiveTo: '1403-12-30',
  fixedAmount: '۱۲۰۰۰۰۰۰', ratePerSquareMeter: 60000 };
const response = () => ({
  code: 200, status(n) { this.code = n; return this; }, json(value) { this.value = value; },
});
async function change(method, body, id) {
  const res = response();
  await changeChargeTariff({ method, user, params: { id }, body }, res);
  return res;
}

test('Jalali tariff boundaries, safe rial amounts and charge settings', async () => {
  const tariff = new ChargeTariff({ ...input, fixedAmount: 0, createdBy: user._id });
  await tariff.validate();
  assert.equal(tariff.days.length, 366);
  for (const patch of [{ effectiveTo: '1402-12-29' }, { effectiveTo: '1402-12-30' },
    { fixedAmount: -1 }, { ratePerSquareMeter: 1.5 }, { title: ' ' }]) {
    await assert.rejects(new ChargeTariff({ ...input, fixedAmount: 0, createdBy: user._id, ...patch }).validate());
  }
  for (const fixedAmount of [true, -1, 0.1, '1e3', Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal((await change('POST', { ...input, fixedAmount })).code, 400);
  }
  for (const roundingUnit of [true, 0, 7, 10000000000000000, '1e2']) {
    const res = response();
    await saveChargeSettings({ user, body: { calculationMethod: 'monthly', roundingUnit } }, res);
    assert.equal(res.code, 400);
  }
});

test('atomic overlap rejection, versioned history, bill guards and independent settings', {
  skip: process.env.WATER_API_TEST !== '1',
}, async t => {
  const db = 'charge_test_' + randomUUID().replaceAll('-', '');
  await mongoose.connect('mongodb://127.0.0.1:' + (process.env.WATER_TEST_PORT || 27017) + '/' + db);
  t.after(async () => {
    try { if (mongoose.connection.name === db) await mongoose.connection.dropDatabase(); }
    finally { await mongoose.disconnect(); }
  });
  const settings = response();
  await getSettings({}, settings);
  assert.deepEqual(settings.value.chargeBilling, { calculationMethod: 'monthly', roundingUnit: 1 });
  await saveChargeSettings({ user, body: { calculationMethod: 'daily', roundingUnit: '۱۰۰' } }, settings);
  await getSettings({}, settings);
  assert.equal(settings.value.history[0].chargeBilling.roundingUnit, 100);
  assert.equal(settings.value.chargeBilling.calculationMethod, 'daily');
  assert.equal(await defaultDueOn(), '');

  const results = await Promise.all([change('POST', input),
    change('POST', { ...input, effectiveFrom: '1403-12-30' })]);
  assert.deepEqual(results.map(r => r.code).sort(), [201, 409]);
  const tariff = results.find(r => r.code === 201).value.tariff;
  assert.equal(tariff.fixedAmount, 12000000);
  assert.equal(tariff.days, undefined);
  const id = String(tariff._id);
  const next = { ...input, effectiveFrom: '1404-01-01', effectiveTo: '1404-01-01' };
  assert.equal((await change('POST', next)).code, 201);
  assert.equal((await change('PATCH', { __v: 0, effectiveTo: next.effectiveTo }, id)).code, 409);
  const bill = await Bill.collection.insertOne({ status: 'draft', lines: [{ charge: { tariff: tariff._id } }] });
  assert.equal((await change('PATCH', { __v: 0, title: 'الف' }, id)).value.drafts, 1);
  const edit = await change('PATCH', { __v: 0, title: 'الف', confirmDrafts: true }, id);
  assert.equal(edit.value.tariff.history[0].title, input.title);
  assert.equal((await change('DELETE', { __v: 0 }, id)).code, 409);
  await Bill.collection.updateOne({ _id: bill.insertedId }, { $set: { status: 'issued' } });
  assert.equal((await change('DELETE', { __v: 1 }, id)).code, 409);
  assert.equal((await change('PATCH', { __v: 1, fixedAmount: 0 }, id)).code, 409);
  const list = response();
  await listChargeTariffs({ query: { from: next.effectiveFrom } }, list);
  assert.equal(list.value.tariffs.length, 1);
  const nextId = String(list.value.tariffs[0]._id);
  assert.equal((await change('DELETE', { __v: 0 }, nextId)).code, 200);
  assert.equal((await change('POST', next)).code, 201);
  await listChargeTariffs({ query: { history: 'true' } }, list);
  assert.equal(list.value.tariffs.length, 3);
});
