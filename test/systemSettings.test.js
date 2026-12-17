import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import SystemSettings, { defaults } from '../src/models/SystemSettings.js';
import { saveSettings, superuserOnly, defaultDueOn } from '../src/controllers/systemSettingsController.js';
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
