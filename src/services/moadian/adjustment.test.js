import test from 'node:test';
import assert from 'node:assert/strict';
import { adjustment } from './adjustment.js';

const item = Object.freeze({quantity:2, rate:100, amount:200, tax:20, total:220, basisPoints:1000});
const source = { lines:[item,item] };
const run = (kind, quantity, rate='100') => adjustment(source, {kind,reason:'آزمون',
  rows:[{quantity,rate},{quantity:kind==='return'?'0':'2',rate:'100'}]});
test('correction preserves identity and recomputes VAT', () => {
  const result = run('correct','۲','۱۵۰');
  assert.equal(result.total,550);
  assert.equal(result.tax,50);
  assert.equal(result.lines[1].amount,200);
  assert.throws(()=>run('correct','2'));
});
test('remaining quantities use original prices and omit returned lines', () => {
  const result = run('return','۱٫۵','999');
  assert.equal(result.total,165);
  assert.equal(result.lines.length,1);
  for (const q of ['3','-1','0','bad']) assert.throws(()=>run('return',q));
});
test('cancellation and validation', () => {
  assert.equal(run('cancel').total,0);
  assert.throws(()=>run('other'));
  assert.throws(()=>adjustment(source,{kind:'cancel',reason:' '}));
  assert.throws(()=>adjustment(source,{kind:'return',reason:'x',rows:[]}));
});
