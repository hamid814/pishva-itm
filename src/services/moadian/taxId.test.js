import test from 'node:test';
import assert from 'node:assert/strict';
import { makeTaxId, parseLastSerial, MAX_SERIAL } from './taxId.js';

test('published DEF5GH vectors, letters and digits, UTC day boundary', () => {
  const day = Date.UTC(2020, 6, 20);
  assert.equal(makeTaxId('DEF5GH', day, 12).taxid,'DEF5GH0481F000000000C2');
  assert.equal(makeTaxId('DEF5GH', day + 86399999, 8173).taxid,'DEF5GH0481F0000001FED8');
  assert.notEqual(makeTaxId('DEF5GH', day - 1, 12).taxid,'DEF5GH0481F000000000C2');
});
test('RC_TICS.IS v1.5 request and inquiry examples', () => {
  const sample = makeTaxId('A11216',1683997837988,49321217);
  assert.equal(sample.taxid,'A1121604C220002F095011');
  assert.equal(sample.inno,'0002F09501');
  for (const id of ['A1112K04D1271489087018','A111DW04E8300004349008','A111DW04E8300003CC4EA5','A111H104EA6001D0B32AC6']) {
    const ms = parseInt(id.slice(6,11),16) * 86400000;
    assert.equal(makeTaxId(id.slice(0,6),ms,parseInt(id.slice(11,21),16)).taxid,id);
  }
});
test('counter and input limits', () => {
  assert.equal(parseLastSerial('0'),0);
  assert.equal(makeTaxId('DEF5GH',0,MAX_SERIAL).taxid.length,22);
  for (const v of ['', '1e2', '1.2', '-1', '1234567890123', null]) assert.throws(() => parseLastSerial(v));
  for (const n of [0, -1, MAX_SERIAL+1, 1.5]) assert.throws(() => makeTaxId('DEF5GH',0,n));
  for (const m of ['A11','A00000','TP1234','P11216','N11216']) assert.throws(() => makeTaxId(m,0,1));
  assert.throws(() => makeTaxId('A11216',-1,1));
});
