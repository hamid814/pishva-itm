import { reviewId, requireApproval } from './allocation.js';
import { checkEnvelope } from './envelopeCheck.js';
import { sealInvoice } from './invoiceEnvelope.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { chargeMapping, draftFromBill } from './drafts.js';
import { billChanges, planAllocation } from '../../utils/paymentAllocation.js';
import { previewSale } from './salePreview.js';

function chargeExample() {
  const x = example(0);
  const line = { _id:'line', service:'fixed', serviceTitle:'شارژ', unit:'قرارداد', quantity:1,
    rate:10000, amount:10000, discount:2500, total:7500, paid:0, tax:0,
    charge:{ vatExempt:true, hasLevies:false, effectiveUnitRate:{ numerator:'10000', denominator:'1' } } };
  Object.assign(x.bill, { lines:[line], subtotal:7500, total:7500, tax:0 });
  x.products = [chargeMapping({ service:'fixed', active:true, sstid:'0123456789012', mu:'001', basisPoints:0 }, true)];
  Object.assign(x.draft, draftFromBill(x.bill, x.products));
  return x;
}

test('charge sale reconciles gross, discount and exempt net with the issued bill', () => {
  const x = chargeExample();
  const { header, body } = previewSale(x).invoice;
  assert.deepEqual([header.tprdis, header.tdis, header.tadis, header.tvam, header.tbill], [10000,2500,7500,0,7500]);
  assert.deepEqual([body[0].prdis,body[0].dis,body[0].adis,body[0].tsstam],[10000,2500,7500,7500]);
  x.draft.lines[0].gross++;
  x.draft.lines[0].discount++;
  assert.throws(() => previewSale(x), /شارژ/);
});

test('charge rejects missing confirmation, wrong unit mapping, fractional rates and rounding drift', () => {
  const { bill, products } = chargeExample();
  const [p] = products;
  assert.throws(() => chargeMapping(p,false));
  assert.throws(() => chargeMapping({...p,mu:''},true));
  assert.throws(() => chargeMapping({...p,basisPoints:1},true));
  for (const change of [{sstid:'123'},{mu:''},{chargeExempt:false},{basisPoints:1},{active:false}])
    assert.throws(() => draftFromBill(bill,[{...p,...change}]));
  for (const change of [{quantity:1.01},{rate:9999.99},{charge:{...bill.lines[0].charge,vatExempt:false}}])
    assert.throws(() => draftFromBill({...bill,lines:[{...bill.lines[0],...change}]},products));
  assert.throws(() => draftFromBill({...bill,status:'draft'},products));
});

test('exact eight-place charge price survives tax preview without rounding', () => {
  const x = chargeExample();
  const line = x.bill.lines[0];
  Object.assign(line, { quantity:100000000, rate:0.00010001, amount:10001, discount:2501 });
  line.charge.effectiveUnitRate = { numerator:'10001', denominator:'100000000' };
  Object.assign(x.draft, draftFromBill(x.bill,x.products));
  const preview = previewSale(x);
  assert.deepEqual(preview.warnings,[]);
  const { body, header } = preview.invoice;
  assert.equal(body[0].fee,0.00010001);
  assert.equal(header.tbill,7500);
  assert.equal(header.tprdis,10001);
  assert.equal(header.tdis,2501);
  line.charge.effectiveUnitRate.numerator = '10002';
  assert.throws(() => previewSale(x), /دقیق/);
  line.rate = 1/3;
  line.charge.effectiveUnitRate = { numerator:'1', denominator:'3' };
  assert.throws(() => draftFromBill(x.bill,x.products), /اعشار/);
});

test('legacy evidence is optional but the current mapping and confirmation must still match', () => {
  const x = chargeExample();
  assert.equal(x.draft.lines[0].exemptionReference, undefined);
  x.draft.lines[0].exemptionReference = 'legacy';
  assert.equal(previewSale(x).invoice.header.tbill,7500);
  x.products[0].mu = '002';
  assert.throws(() => previewSale(x), /نگاشت/);
  x.products[0].mu = '001';
  x.products[0].chargeExempt = false;
  assert.throws(() => previewSale(x), /معافیت/);
});

test('charge payment applies net once and leaves excess as credit', () => {
  const { bill } = chargeExample();
  const payment = { contractor:bill.contractor, amount:10000 };
  const {rows,remaining} = planAllocation(payment,[bill],'fifo');
  assert.equal(remaining,2500);
  assert.equal(rows[0].amount,7500);
  assert.equal(billChanges(bill,rows,false,'op').$set.status,'paid');
  assert.throws(() => planAllocation(payment,[bill],'manual',[{line:'line',amount:7501}]));
  bill.paid = bill.lines[0].paid = 7500;
  assert.throws(() => planAllocation(payment,[bill],'fifo'));
  assert.equal(billChanges(bill,rows,true,'reverse').$set.paid,0);
});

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
test('current invoice export rejects fractional charge rates instead of silently rounding them', () => {
  const x = example(0);
  const sums = { subtotal: 1666667, tax: 0, total: 1666667 };
  Object.assign(x.draft, sums);
  Object.assign(x.bill, sums);
  Object.assign(x.draft.lines[0], {
    quantity: 2000, rate: 10000 / 12, amount: sums.total, total: sums.total, tax: 0, basisPoints: 0,
  });
  assert.throws(() => previewSale(x), /اطلاعات ردیف/);
});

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
