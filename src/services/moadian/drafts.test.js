import test from 'node:test';
import assert from 'node:assert/strict';
import { mapping, draftFromBill } from './drafts.js';

const input = { sstid:'۰۱۲۳۴۵۶۷۸۹۰۱۲', mu:'۰۰۱', rate:'۹٫۲۵', active:true };
const product = { ...mapping(input), service:'water' };
const row = { service:'water', serviceTitle:'آب', quantity:1, rate:10000, amount:10000, tax:925, total:10925 };
const bill = { status:'partial', lines:[row], subtotal:10000, tax:925, total:10925, previousBalance:600, paid:300 };
test('normalize codes without losing leading zeros and reject missing or malformed rates', () => {
  assert.equal(product.sstid,'0123456789012');
  assert.equal(product.mu,'001');
  assert.equal(product.basisPoints,925);
  assert.equal(mapping({...input,rate:'0'}).basisPoints,0);
  for (const bad of [{sstid:'1'}, {mu:'123456789'}, {rate:''}, {rate:'1.234'}, {rate:'101'}, {rate:'-1'}, {active:'false'}])
    assert.throws(() => mapping({...input,...bad}));
});
test('draft snapshots only current charges and preserves exact totals', () => {
  const local = {...product};
  const draft = draftFromBill(bill,[local]);
  local.sstid = '9999999999999';
  assert.equal(draft.lines[0].sstid,product.sstid);
  assert.equal(draft.total,10925);
  assert.equal(draft.previousBalance,undefined);
  assert.equal(draft.paid,undefined);
});
test('reject invalid, unmapped, corrected, cancelled and inconsistent bills', () => {
  for (const bad of [{status:'cancelled'}, {status:'draft'}, {settledBy:'id'}, {settlementOf:'id'},
    {tax:1}, {total:2}, {lines:[{...row,deduction:2}]}, {lines:[{...row,quantity:0}]}])
    assert.throws(() => draftFromBill({...bill,...bad},[product]));
  for (const products of [[],[{...product,active:false}],[{...product,basisPoints:1000}]])
    assert.throws(() => draftFromBill(bill,products));
});
test('water fixed fee rounding is explicit and limited to one rial', () => {
  const make = tax => ({...bill,tax,total:10000+tax,lines:[{...row,serviceCode:'water-fee',
    water:{vatRate:9.25},tax,total:10000+tax}]});
  assert.equal(draftFromBill(make(924),[product]).lines[0].rounding,true);
  assert.throws(() => draftFromBill(make(923),[product]));
});
