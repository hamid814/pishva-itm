import test from 'node:test';
import assert from 'node:assert/strict';
import { financialRows, coverageRow } from '../src/controllers/chargeReports.js';

const charge = {start:'1402-12-29',end:'1403-01-03',days:3};
const bill = { _id:'b',number:'1',issuedOn:'1403-01-10',dueOn:'1403-01-11',contractor:{_id:'old',name:'الف'},
  lines:[{_id:'line',sourceId:'c',serviceCode:'charge-variable',charge,total:100,discount:5,paid:31}] };
const payments = [{receivedOn:'1403-02-01',allocations:[{bill:'b',line:'line',amount:31},{bill:'b',line:'other',amount:20}]}];
const contracts = new Map([['c',{contractNumber:1,user:'new'}]]);
const run = opts => financialRows([bill],payments,contracts,{...charge,today:'1403-03-01',...opts});

test('historic owner, real receipts and exact additive annual shares',()=>{
  const {summary,annual,rows} = run();
  assert.equal(rows[0].former,true);
  assert.equal(summary.bills,1);
  assert.equal(summary.net,100);
  assert.equal(summary.overdue,69);
  assert.equal(summary.gross,105);
  assert.equal(annual.length,2);
  for (const key of ['net','paid','balance','discount','gross'])
    assert.equal(annual[0][key]+annual[1][key],summary[key]);
  assert.equal(run({basis:'issued'}).summary.net,0);
  assert.equal(run({basis:'received'}).summary.paid,0);
  assert.equal(run({basis:'received',end:'1403-03-01'}).summary.paid,31);
  assert.equal(run({basis:'issued',end:'1403-03-01'}).summary.paid,31);
});

test('coverage clips inclusive contract end and flags ownership and tariff gaps',()=>{
  const row = coverageRow({contractStartDate:'1402-12-29',contractEndDate:'1403-01-01',
    ownershipHistory:[{startDate:'1402-12-29',endDate:'1403-01-01',owner:'old'}]},
  [{...charge,number:'1',contractor:'old'}],[],charge.start,charge.end,new Map([['old','الف']]));
  assert.equal(row.days,2);
  assert.equal(row.percent,100);
  assert.equal(row.parts[0].owner,'الف');
  assert.ok(row.parts[1].missingOwner && row.parts[1].missingTariff);
});
