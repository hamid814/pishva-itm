import test from 'node:test';
import assert from 'node:assert/strict';
import { makeTaxId } from './taxId.js';
import { fiscalNumber, prepareAdjustment, referenceEntry } from './references.js';

const memory = 'A11216';
const id = n => makeTaxId(memory,1683997837988,n).taxid;
const item = {quantity:2,rate:100,amount:200,tax:20,total:220,basisPoints:1000};
const source = {lines:[item,item],total:440,subtotal:400,tax:40};
const confirm = (n,parent='',revision=0) => ({confirmed:true,revision,parent,taxid:id(n)});
const root = referenceEntry(source,null,null,confirm(1),memory);

test('check memory, date, checksum and distinction from receipt',()=>{
  assert.equal(fiscalNumber(id(1).toLowerCase(),memory),id(1));
  assert.throws(()=>fiscalNumber(id(1),'A11217'));
  assert.throws(()=>fiscalNumber(id(1),memory,0));
  assert.throws(()=>fiscalNumber(id(1).slice(0,-1)+(Number(id(1).at(-1))+1)%10,memory));
  assert.throws(()=>fiscalNumber('receipt',memory));
});
test('chain preserves original line indexes and limits returns to remaining quantity',()=>{
  const proposal = {...prepareAdjustment(source,root,{kind:'return',parent:id(1),reason:'x',
    rows:[{quantity:'0'},{quantity:'1'}]}),revision:2};
  assert.equal(proposal.ins,4);
  const next = referenceEntry(source,root,proposal,confirm(2,id(1),2),memory);
  const body = {kind:'return',parent:id(2),reason:'x',rows:[{quantity:'0.5'}]};
  const result = prepareAdjustment(source,next,body);
  assert.equal(result.lines[0].index,1);
  assert.equal(result.total,55);
  assert.equal(result.irtaxid,id(2));
  assert.throws(()=>prepareAdjustment(source,next,{...body,rows:[{quantity:'2'}]}));
  assert.throws(()=>prepareAdjustment(source,next,{...body,parent:id(1)}));
});
test('closed chains, unconfirmed, stale and duplicate references fail',()=>{
  const proposal = {...prepareAdjustment(source,root,{kind:'cancel',parent:id(1),reason:'x'}),revision:2};
  assert.equal(proposal.ins,3);
  assert.throws(()=>referenceEntry(source,root,proposal,confirm(1,id(1),2),memory));
  assert.throws(()=>referenceEntry(source,root,proposal,confirm(2,id(1),1),memory));
  assert.throws(()=>referenceEntry(source,null,null,{...confirm(1),confirmed:false},memory));
  const closed = referenceEntry(source,root,proposal,confirm(2,id(1),2),memory);
  assert.throws(()=>prepareAdjustment(source,closed,{kind:'cancel',parent:id(2),reason:'x'}));
});
