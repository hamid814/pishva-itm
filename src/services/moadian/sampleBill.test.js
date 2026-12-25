import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleBuyer, sampleDatabase, waterCharge } from './sampleBill.js';
import { draftFromBill } from './drafts.js';
import { previewSale } from './salePreview.js';
import { seedNationalId } from '../../utils/seedNationalId.js';

const buyer = {name:'نمونه',contractNumber:77,nationalId:seedNationalId(10,true),
  address:'نشانی نمونه',postalCode:'0123456789',mobile:'09990000077',landline:'02100000000',area:135};
const tariff = {quantity:1,rate:285000,base:285000,vat:10,sstid:'0123456789012'};
test('only local development connections are permitted',()=>{
  const check=(uri,mode='development')=>sampleDatabase({NODE_ENV:mode,MONGO_URI:uri});
  const uri='mongodb://127.0.0.1:27017/pishva-itm-dev';
  assert.equal(check(uri),uri);
  assert.equal(check(uri+'?replicaSet=rs0'),uri+'?replicaSet=rs0');
  assert.throws(()=>check(uri,'production'));
  for(const u of ['mongodb://remote/test-dev','mongodb://localhost/live',uri+'?other=1'])
    assert.throws(()=>check(u));
});
test('company contact, ownership and amount checks',()=>{
  const {user,contract} = sampleBuyer(buyer);
  assert.equal(contract.landline,buyer.landline);
  assert.equal(user.phoneNumber,buyer.mobile);
  assert.equal(user.economicCode,buyer.nationalId);
  assert.throws(()=>sampleBuyer({...buyer,mobile:buyer.landline}));
  assert.throws(()=>sampleBuyer({...buyer,area:undefined}));
  assert.throws(()=>waterCharge({...tariff,base:1}));
  assert.throws(()=>waterCharge({...tariff,quantity:-1}));
});
test('manual contract water bill reaches credit sale preview with separate tax',()=>{
  const {user} = sampleBuyer(buyer);
  const {product,line,total} = waterCharge(tariff);
  const companyId='12345678901';
  const bill={_id:'b',status:'issued',contractor:'u',paid:0,subtotal:line.amount,tax:line.tax,total,
    lines:[{...line,service:'s',serviceTitle:'آب‌بها',unit:'مترمکعب',total}]};
  const draft={...draftFromBill(bill,[{...product,service:'s'}]),companyId,status:'draft',
    contractor:'u',buyerId:user.nationalId,naturalOrLegal:'legal',tinb:user.economicCode};
  const preview = () => previewSale({draft,bill,buyer:{...user,_id:'u'},records:[],input:{setm:2},
    memory:'A11216',serial:1,now:1683997837988,seller:{nationalId:companyId,economicCode:companyId}});
  const {invoice} = preview();
  assert.equal(invoice.body[0].mu,'1647');
  draft.lines[0].unit = 'متر مکعب';
  assert.equal(preview().invoice.body[0].mu,'1647');
  draft.lines[0].mu = '1234';
  assert.equal(preview().invoice.body[0].mu,'1234');
  draft.lines[0].unit = 'لیتر';
  draft.lines[0].mu = '';
  assert.ok(!('mu' in preview().invoice.body[0]));
  assert.equal(invoice.header.tbill,313500);
  assert.equal(invoice.header.tvam,28500);
  assert.equal(invoice.body[0].sstid,tariff.sstid);
});
