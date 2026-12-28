import test from 'node:test';
import assert from 'node:assert/strict';
import { units, matchesUnit } from '../client/src/lib/taxUnits.js';

test('tax unit catalogue has unique numeric codes and supports Persian search', () => {
  assert.equal(new Set(units.map(u => u.code)).size, units.length);
  assert.ok(units.length >= 100 && units.every(u => /^\d{1,8}$/.test(u.code) && u.name.trim()));
  const search = query => units.filter(unit => matchesUnit(unit,query)).map(u => u.code);
  assert.deepEqual(search('۱۶۴۵'), ['1645']);
  assert.deepEqual(search('١٦٤٧'), ['1647']);
  assert.deepEqual(search('مترمربع').sort(), ['16116','1645']);
  assert.deepEqual(search('كيلو‌گرم'), ['164']);
  assert.deepEqual(search('ناشناخته'), []);
});
