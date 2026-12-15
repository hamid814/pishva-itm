import test from 'node:test';
import assert from 'node:assert/strict';
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';
import { defaultRoles, hasPermission, permissions } from '../src/rbac.js';
import { assignedRoles, canManage, requestedRoles } from '../src/utils/userRoles.js';

const catalog = defaultRoles.map(data => new Role(data).toObject());
const admin = assignedRoles({ role: 'admin' }, catalog);
const target = (...roles) => requestedRoles({ roles }, catalog);

test('legacy fallback is only used when role references are absent', () => {
  assert(hasPermission(admin, permissions.readUsers));
  for (const roles of [[], null, ['missing']]) {
    assert.deepEqual(assignedRoles({ role: 'admin', roles }, catalog), []);
  }
});

test('only active assigned roles grant permissions', () => {
  const account = new User(target('employee', 'admin'));
  const assigned = assignedRoles(account, catalog);
  assert(hasPermission(assigned, permissions.createContractors));
  const disabled = assigned.map(r => ({ ...r, isActive: r.code !== 'admin' }));
  assert(!hasPermission(disabled, permissions.createContractors));
  assert(!hasPermission(assigned, 'unknown'));
});

test('reject invalid, ambiguous, inactive and duplicate role selections', () => {
  assert.equal(target(), null);
  assert.equal(target('unknown'), null);
  assert.equal(target('admin', 'admin'), null);
  assert.equal(requestedRoles({ role: 'admin', roles: ['employee'] }, catalog), null);
  assert.equal(requestedRoles({ role: 'admin' }, [{ ...admin[0], isActive: false }]), null);
});

test('contractor-only permissions do not extend to mixed accounts', () => {
  const mixed = target('boardmember', 'contractor');
  assert.equal(mixed.role, 'contractor');
  for (const action of ['create', 'update']) {
    assert(canManage(admin, target('contractor'), catalog, action));
    assert(!canManage(admin, mixed, catalog, action));
    assert(!canManage(admin, target('superuser'), catalog, action));
    assert(canManage(assignedRoles({ role: 'superuser' }, catalog), mixed, catalog, action));
  }
});
