import test from 'node:test';
import assert from 'node:assert/strict';
import Role from '../src/models/Role.js';
import { defaultRoles, hasPermission, permissions as p } from '../src/rbac.js';
import { requestedRoles, assignedRoles } from '../src/utils/userRoles.js';
import { addWaterPermissions, canEditReading } from '../src/utils/waterRoles.js';
import { streetAccess } from '../src/controllers/streetController.js';

const catalog = defaultRoles.map(data => new Role(data).toObject());
const roles = code => assignedRoles(requestedRoles({ roles: [code] }, catalog), catalog);

test('reader can select streets without access to user records or street management', async () => {
  for (const role of defaultRoles) await new Role(role).validate();
  const actorRoles = roles('meterreader');
  assert.deepEqual([...actorRoles[0].permissions].sort(), [
    p.readSubscriptions, p.readReadings, p.createReadings, p.updateOwnReadings, p.createWaterEvents,
  ].sort());
  const access = method => streetAccess({ method, actorRoles },
    { status: code => ({ json: () => code }) }, () => 200);
  assert.equal(access('GET'), 200);
  assert.equal(access('PUT'), 403);
  assert.equal(access('POST'), 403);
});

test('water permissions separate reporting, billing, operations and settings', () => {
  const expected = {
    readSubscriptions: ['admin', 'accountant', 'boardmember', 'meterreader'],
    deleteSubscriptions: [],
    readAnomalies: ['admin', 'accountant', 'boardmember'],
    createBills: ['admin', 'accountant'],
    autoCreateBills: ['admin', 'accountant'],
    cancelBills: ['admin'],
    updateWaterConnection: ['admin'],
    estimateReadings: ['admin'],
    reviewAnomalies: ['admin'],
    manageWaterTariffs: [],
    manageWaterSettings: [],
  };
  for (const [key, codes] of Object.entries(expected)) {
    for (const role of catalog) {
      assert.equal(hasPermission([role], p[key]), role.code === 'superuser' || codes.includes(role.code),
        role.code + ' ' + key);
    }
  }
});

test('own edits stop at Tehran midnight, active bills block even superusers', () => {
  const reading = { createdBy: 'a', createdAt: new Date('2026-12-15T20:20:00Z') };
  const opts = { now: new Date('2026-12-15T20:29:59Z'), hasActiveBill: false };
  const reader = roles('meterreader');
  assert(canEditReading(reader, 'a', reading, opts));
  assert(!canEditReading(reader, 'b', reading, opts));
  assert(!canEditReading([{ ...reader[0], isActive: false }], 'a', reading, opts));
  opts.now = new Date('2026-12-15T20:30:00Z');
  assert(!canEditReading(reader, 'a', reading, opts));
  assert(canEditReading(roles('admin'), 'b', reading, opts));
  opts.hasActiveBill = true;
  assert(!canEditReading(roles('superuser'), 'a', reading, opts));
});

test('existing role updates only add water and bill permissions', async t => {
  const updates = t.mock.method(Role, 'updateOne', async () => ({}));
  const cleanup = t.mock.method(Role, 'updateMany', async () => ({}));
  await addWaterPermissions();
  assert.deepEqual(cleanup.mock.calls[0].arguments[0], { code: { $ne: 'superuser' }, permissions: p.deleteSubscriptions });
  assert.deepEqual(updates.mock.calls.map(call => call.arguments[0].code).sort(),
    ['accountant', 'admin', 'boardmember', 'meterreader', 'superuser']);
  for (const { arguments: [filter, update] } of updates.mock.calls) {
    const grants = roles(filter.code)[0].permissions.filter(code =>
      /^(water|bills)\./.test(code));
    assert.deepEqual(update, { $addToSet: { permissions: { $each: grants } } });
  }
});
