import test from 'node:test';
import assert from 'node:assert/strict';
import { manualDraft } from './manual.js';
import { previewSale } from './salePreview.js';
import { listPipeline, listOptions } from './workspace.js';

const item = {title:'فروش کنتور', unit:'عدد', sstid:'۰۱۲۳۴۵۶۷۸۹۰۱۲', mu:'001',
  rate:'۲۰۰۰', quantity:'۱٫۵', vat:'۱۰', discount:'۵۰۰'};
const input = { number:'۱۴۰۵-۱۰', issuedOn:'۱۴۰۵/۰۱/۱۲', naturalOrLegal:'legal',
  buyer:'شرکت نمونه', buyerId:'12345678906', tinb:'12345678906', setm:3, pmt:4, trn:'۰۰۱',
  paid:'۱۳۷۵', sentViaSepidar:false, lines:[item] };
const preview = draft => previewSale({draft:{...draft,status:'draft',companyId:'12345678901'},
  seller:{nationalId:'12345678901',economicCode:'12345678901'}, memory:'A11216', serial:1, now:1683997837988});

test('manual draft and sale preview need no bill, payment record or user', () => {
  const d = manualDraft(input);
  assert.equal(d.number,'M-1405-10');
  assert.equal(d.issuedOn,'1405-01-12');
  assert.equal(d.bill,undefined);
  assert.equal(d.contractor,undefined);
  assert.deepEqual([d.subtotal,d.tax,d.total],[2500,250,2750]);
  const {header:h,body,payments} = preview(d).invoice;
  assert.deepEqual([h.tprdis,h.tdis,h.tadis,h.tvam,h.tbill],[3000,500,2500,250,2750]);
  assert.deepEqual([h.cap,h.insp,h.tvop],[1250,1250,125]);
  assert.equal(body[0].sstid,'0123456789012');
  assert.deepEqual(payments,[{pmt:4,pv:1375,trn:'001'}]);
});
test('catalog values override submitted codes and totals, inactive mappings fail',()=>{
  const x = {...input, lines:[item,{...item,service:'s',amount:3,tax:2}]};
  const catalog = new Map([['s',{title:'خدمت',unit:'ماه',basisPoints:0,sstid:'1111111111111'}]]);
  assert.throws(()=>manualDraft(x));
  const d=manualDraft(x,catalog);
  assert.equal(d.lines[1].title,'خدمت');
  assert.equal(d.total,5250);
  assert.equal(preview(d).invoice.body[1].vra,0);
});
test('natural buyer and credit sale without phantom receipts',()=>{
  const d=manualDraft({...input,naturalOrLegal:'natural',buyerId:'1234567891',tinb:'',bpc:'0123456789',setm:2});
  const result=preview(d).invoice;
  assert.equal(result.header.bpc,'0123456789');
  assert.equal(result.header.tob,1);
  assert.deepEqual(result.payments,[]);
  assert.equal(preview(manualDraft({...input,setm:1})).invoice.payments[0].pv,2750);
});
test('malformed lines, duplicate-scope inputs and bad identities are rejected',()=>{
  for (const x of [{number:'../'}, {buyerId:'12345678900'}, {lines:[]}, {paid:'0'}, {paid:'2750'},
    {setm:4}, {pmt:1}, {sentViaSepidar:'yes'}, {tinb:''}]) assert.throws(()=>manualDraft({...input,...x}));
  for (const x of [{quantity:'1e2'},{rate:'-1'},{discount:'3000'},{quantity:'0.000000001'},
    {vat:'101'},{sstid:'x'},{rate:'9007199254740991'}])
    assert.throws(()=>manualDraft({...input,lines:[{...item,...x}]}));
  assert.throws(()=>preview(manualDraft({...input,sentViaSepidar:true})));
});
test('separate collections share company and date scope without changing the existing bill index',()=>{
  const pipeline=listPipeline('x',listOptions({from:'1405-01-01'}),'bills','submissions','manuals');
  assert.equal(pipeline[1].$unionWith.coll,'manuals');
  assert.deepEqual(pipeline[1].$unionWith.pipeline[0].$match,{companyId:'x',issuedOn:{$gte:'1405-01-01'}});
});
