import test from 'node:test';
import assert from 'node:assert/strict';
import Role from '../src/models/Role.js';
import { saveRole, listRoles } from '../src/controllers/roleController.js';
import User from '../src/models/User.js';
import { defaultRoles, hasPermission, permissions } from '../src/rbac.js';
import { assignedRoles, canManage, requestedRoles } from '../src/utils/userRoles.js';

const catalog = defaultRoles.map(data => new Role(data).toObject());
const admin = assignedRoles({ role: 'admin' }, catalog);
const target = (...roles) => requestedRoles({ roles }, catalog);

test('all permissions alone cannot grant superuser', () => {
  const actor = [{ ...catalog[0], code: 'custom', permissions: Object.values(permissions) }];
  assert(!canManage(actor, target('superuser'), catalog, 'create'));
});

test('role management validates grants, protects system roles and detects conflicts', async t => {
  const root = catalog.find(r => r.code === 'superuser');
  const body = { name: 'Viewer', code: 'viewer', permissions: ['users.read'], isActive: true };
  const viewer = { ...body, _id: '123', updatedAt: new Date() };
  const request = async (data, id, actorRoles = [root]) => {
    const res = {
      status(n) { this.code = n; return this; },
      json(value) { this.value = value; },
    };
    await saveRole({ body: data, params: { id }, roleCatalog: [...catalog, viewer], actorRoles }, res);
    return res;
  };
  assert.equal((await request({ ...body, code: root.code }, String(root._id))).code, 403);
  assert.equal((await request({ ...body, permissions: ['unknown'] })).code, 400);
  assert.equal((await request(body, undefined, [])).code, 403);
  assert.equal((await request(body, viewer._id)).code, 409);
  t.mock.method(Role, 'create', async data => data);
  assert.deepEqual((await request(body)).value.role, { ...body, companyAccountsConfigured: true });
  Role.create.mock.mockImplementation(async () => { throw Object.assign(new Error(), { code: 11000 }); });
  assert.equal((await request(body)).code, 409);
  t.mock.method(Role, 'findOneAndUpdate', async (filter, update) => {
    assert.deepEqual(filter, { _id: viewer._id, updatedAt: viewer.updatedAt });
    return update.$set;
  });
  const result = await request({ ...body, updatedAt: viewer.updatedAt.toISOString(), isActive: false }, viewer._id);
  assert.equal(result.value.role.isActive, false);
});

test('role counts include legacy and current assignments', async t => {
  const role = catalog[0];
  t.mock.method(User, 'aggregate', async () => [
    { _id: role.code, count: 2 }, { _id: role._id, count: 3 },
  ]);
  await listRoles({ roleCatalog: [role] }, { json: data => assert.equal(data.roles[0].count, 5) });
});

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
  const manager = admin.map(role => ({
    ...role, permissions: [...role.permissions, permissions.readCompanyAccounts],
  }));
  const mixed = target('boardmember', 'contractor');
  assert.equal(mixed.role, 'contractor');
  for (const action of ['create', 'update']) {
    // The operator cannot delegate the contractor's company account permission without holding it.
    assert(!canManage(admin, target('contractor'), catalog, action));
    assert(canManage(manager, target('contractor'), catalog, action));
    assert(!canManage(manager, mixed, catalog, action));
    assert(!canManage(manager, target('superuser'), catalog, action));
    assert(canManage(assignedRoles({ role: 'superuser' }, catalog), mixed, catalog, action));
  }
});
