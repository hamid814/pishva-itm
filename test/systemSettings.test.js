import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import SystemSettings, { defaults } from '../src/models/SystemSettings.js';
import { saveSettings, saveCompany, superuserOnly, defaultDueOn } from '../src/controllers/systemSettingsController.js';
import { billDetails } from '../src/controllers/billController.js';
import Bill from '../src/models/Bill.js';
import { tehranToday } from '../src/utils/subscriptionFields.js';

function response() {
  return {
    code: 200,
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; },
  };
}

test('system settings require an active superuser', () => {
  for (const [code, isActive, allowed] of [['admin', true, false], ['superuser', false, false], ['superuser', true, true]]) {
    const res = response();
    let passed = false;
    superuserOnly({ actorRoles: [{ code, isActive }] }, res, () => { passed = true; });
    assert.equal(passed, allowed);
    assert.equal(res.code, allowed ? 200 : 403);
  }
});

test('company settings validate, preserve leading zeros and record only the company change', async t => {
  const update = t.mock.method(SystemSettings, 'updateOne', async () => ({}));
  const user = { _id: new mongoose.Types.ObjectId() };
  for (const body of [{ name: ' ' }, { name: 'A', phone: {} }, { name: 'A', address: 'x'.repeat(301) }]) {
    const res = response();
    await saveCompany({ user, body }, res);
    assert.equal(res.code, 400);
  }
  assert.equal(update.mock.calls.length, 0);
  const res = response();
  await saveCompany({ user, body: { name: ' Test ', nationalId: '00123', preferences: {} } }, res);
  const [, change] = update.mock.calls[0].arguments;
  assert.deepEqual(Object.keys(change.$set), ['company']);
  assert.equal(change.$set.company.name, 'Test');
  assert.equal(change.$set.company.nationalId, '00123');
  assert.equal(change.$set.company.preferences, undefined);
  assert.equal(change.$push.companyHistory.by, user._id);
  await new SystemSettings({ company: res.body, companyHistory: [change.$push.companyHistory] }).validate();
});

test('bill details expose only the current company header and tolerate missing settings', async t => {
  const bill = { number: 'B-1' };
  t.mock.method(Bill, 'findById', () => ({ populate() { return this; }, lean: () => bill }));
  let settings;
  t.mock.method(SystemSettings, 'findById', () => ({
    select(fields) { assert.equal(fields, 'company'); return this; }, lean: () => settings,
  }));
  for (settings of [null, { company: { name: 'Test' }, preferences: {} }]) {
    const res = response();
    await billDetails({ params: { id: new mongoose.Types.ObjectId().toString() } }, res);
    assert.deepEqual(res.body, { bill, company: settings?.company });
  }
});

test('settings validate numeric ranges and audit the actor without replacing billing rules', async t => {
  const update = t.mock.method(SystemSettings, 'updateOne', async () => ({}));
  const user = { _id: new mongoose.Types.ObjectId() };
  for (const changes of [{ alertPercent: 0 }, { minReadings: 1 }, { chequeDays: -1 }, { dueDays: 1.5 }, { managerApproval: 'false' }]) {
    const res = response();
    await saveSettings({ body: { ...defaults, ...changes }, user }, res);
    assert.equal(res.code, 400);
  }
  assert.equal(update.mock.calls.length, 0);
  const res = response();
  await saveSettings({ body: { ...defaults, alertPercent: '۴۰', dueDays: '', managerApproval: true }, user }, res);
  assert.equal(res.body.alertPercent, 40);
  assert.equal(res.body.dueDays, null);
  const [, change] = update.mock.calls[0].arguments;
  assert.deepEqual(change.$set, { preferences: res.body });
  assert.equal(change.$push.preferenceHistory.by, user._id);
  assert.equal(change.$push.preferenceHistory.preferences.managerApproval, true);
  t.mock.method(SystemSettings, 'preferencesForUse', async () => ({ dueDays: 0 }));
  assert.equal(await defaultDueOn(), tehranToday());
});
