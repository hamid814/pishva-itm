import { reviewId, requireApproval } from './allocation.js';
import { checkEnvelope } from './envelopeCheck.js';
import { sealInvoice } from './invoiceEnvelope.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { previewSale } from './salePreview.js';

function example(paid) {
  const sums = { subtotal: 10000, tax: 1000, total: 11000 };
  return {
    draft: { ...sums, status:'draft', bill:'bill', contractor:'buyer', companyId:'12345678901',
      buyerId:'11111111111', lines:[{title:'خدمت', sstid:'0123456789012', quantity:2,
        rate:5000, amount:10000, basisPoints:1000, tax:1000, total:11000, mu:'001'}] },
    seller:{ nationalId:'12345678901', economicCode:'۱۲۳۴۵۶۷۸۹۰۱' },
    buyer:{ _id:'buyer', naturalOrLegal:'legal', nationalId:'11111111111' },
    bill:{ _id:'bill', contractor:'buyer', ...sums, paid, status:!paid?'issued':paid===11000?'paid':'partial' },
    input:{ tinb:'۱۱۱۱۱۱۱۱۱۱۱', setm:!paid?2:paid===11000?1:3 },
    memory:'A11216', now:1683997837988, serial:49321217,
    records:paid?[{method:'pos', status:'approved', contractor:'buyer', amount:paid+100, tracking:'۰۰۲',
      allocations:[{bill:'bill',amount:paid},{bill:'other',amount:100}]}]:[],
  };
}
test('credit sale does not invent payments or consume a serial', () => {
  const x = example(0);
  const a = previewSale(x);
  assert.deepEqual(a,previewSale(x));
  assert.equal(a.invoice.header.taxid,'A1121604C220002F095011');
  assert.equal(a.invoice.header.tinb,'11111111111');
  assert.equal(a.invoice.header.setm,2);
  assert.deepEqual(a.invoice.payments,[]);
});
test('cash uses only the allocated portion, including leading zeros in references', () => {
  const {payments,header} = previewSale(example(11000)).invoice;
  assert.equal(header.setm,1);
  assert.deepEqual(payments,[{pmt:4,pv:11000,trn:'002'}]);
});
test('mixed cash/credit split excludes VAT in header', () => {
  const {header,body} = previewSale(example(5500)).invoice;
  assert.deepEqual([header.cap,header.insp,header.tvop,body[0].cop,body[0].vop],[5000,5000,500,5500,500]);
});
test('natural buyer can supply postal code instead of economic code', () => {
  const x=example(0);
  x.buyer.naturalOrLegal='natural';
  x.buyer.nationalId=x.draft.buyerId='0123456789';
  x.input={setm:2,bpc:'۰۱۲۳۴۵۶۷۸۹'};
  assert.equal(previewSale(x).invoice.header.bpc,'0123456789');
});
test('fail closed on changed buyer, amount, settlement, unconfirmed cheque and prior submission', () => {
  for (const change of [
    x=>x.buyer.nationalId='999', x=>x.input.tinb='', x=>x.input.setm=2,
    x=>x.draft.sentViaSepidar=true, x=>x.bill.total++, x=>x.bill.paid++,
    x=>x.records[0].method='cheque', x=>x.records[0].operation={},
    x=>x.draft.lines[0].quantity=2.000000001, x=>x.draft.lines[0].rate++,
  ]) {
    const x=example(5500);
    change(x);
    assert.throws(()=>previewSale(x));
  }
});

test('local JWS/JWE check preserves Persian invoice and returns no secrets or signed packet', async () => {
  const { invoice } = previewSale(example(5500));
  const before = JSON.stringify(invoice);
  assert.deepEqual(await checkEnvelope(invoice), { localOnly: true, verified: true });
  assert.equal(JSON.stringify(invoice), before);
});

test('reject incomplete payload and do not accept arbitrary key material', () => {
  assert.throws(() => sealInvoice({}, {}, {}), /Incomplete invoice/);
  assert.throws(() => sealInvoice(previewSale(example(0)).invoice, { certificate: 'invalid' }, {}));
});

test('bill preview uses saved buyer fields unless explicitly overridden', () => {
  const x = example(0);
  x.draft.naturalOrLegal = 'legal';
  x.draft.tinb = '01234567890';
  delete x.input.tinb;
  assert.equal(previewSale(x).invoice.header.tinb, '01234567890');
  x.input.tinb = '12345678901';
  assert.equal(previewSale(x).invoice.header.tinb, x.input.tinb);
  assert.equal(x.draft.tinb, '01234567890');
  x.input.tinb = '';
  assert.throws(() => previewSale(x));
  x.buyer.naturalOrLegal = 'natural';
  assert.throws(() => previewSale(x), /خریدار یا وضعیت/);
});
test('natural buyer keeps the postal code from the bill draft', () => {
  const x = example(0);
  x.buyer.naturalOrLegal = x.draft.naturalOrLegal = 'natural';
  x.buyer.nationalId = x.draft.buyerId = '0123456789';
  x.draft.bpc = '0987654321';
  delete x.input.tinb;
  assert.equal(previewSale(x).invoice.header.bpc, x.draft.bpc);
});

test('numbering binds consent to one draft, fiscal day, serial, values and payment details',()=>{
  const x = example(11000);
  const review = reviewId('a',previewSale(x));
  const consent = {review,confirm:true};
  const verify = (change={},input=consent,id='a')=>requireApproval(input,id,previewSale({...x,...change}));
  verify({now:x.now+10});
  assert.throws(()=>verify({now:x.now+86400000}));
  assert.throws(()=>verify({serial:x.serial+1}));
  assert.throws(()=>verify({input:{...x.input,tinb:'22222222222'}}));
  assert.throws(()=>verify({records:[{...x.records[0],tracking:'999'}]}));
  assert.throws(()=>verify({},consent,'b'));
  assert.throws(()=>verify({},{review}));
  assert.throws(()=>verify({},{...consent,simulation:'success'}));
  assert.throws(()=>requireApproval(consent,'a',{...previewSale(x),warnings:['check']}));
});
