import test from 'node:test';
import assert from 'node:assert/strict';
import Street from '../src/models/Street.js';
import { saveStreet, streetAccess } from '../src/controllers/streetController.js';

test('street names and order normalize before storage', async () => {
  const street = new Street({ name: '  كوي   ۱۲ ', readingOrder: '٣' });
  await street.validate();
  assert.equal(street.name, 'کوی 12');
  assert.equal(street.readingOrder, 3);
  assert.ok(Street.schema.path('name').options.unique);
});

test('rejects invalid names and nonpositive or fractional order', async () => {
  for (const name of ['', '  ', 12, null]) {
    await assert.rejects(new Street({ name, readingOrder: 1 }).validate());
  }
  for (const readingOrder of [undefined, 0, -1, 1.5, '1e2', true, '۹۰۰۷۱۹۹۲۵۴۷۴۰۹۹۲']) {
    await assert.rejects(new Street({ name: 'الف', readingOrder }).validate());
  }
});

test('only active superuser can write, users.read can list', () => {
  const access = (method, code, isActive = true) => streetAccess({
    method, actorRoles: [{ code, isActive, permissions: ['users.read'] }],
  }, { status: code => ({ json: () => code }) }, () => 200);
  assert.equal(access('GET', 'admin'), 200);
  for (const method of ['POST', 'PUT']) {
    assert.equal(access(method, 'admin'), 403);
    assert.equal(access(method, 'superuser', false), 403);
    assert.equal(access(method, 'superuser'), 200);
  }
});

test('duplicate name returns conflict on edit without changing other fields', async t => {
  const street = new Street({ name: 'الف', readingOrder: 1 });
  t.mock.method(Street, 'findById', async () => street);
  t.mock.method(street, 'save', async () => { throw Object.assign(new Error(), { code: 11000 }); });
  const id = street.id;
  const result = await saveStreet({
    params: { id }, body: { name: 'ب', readingOrder: '۲', _id: new Street().id },
  }, { status: code => ({ json: () => code }) });
  assert.equal(result, 409);
  assert.equal(street.id, id);
  assert.equal(street.readingOrder, 2);
});
