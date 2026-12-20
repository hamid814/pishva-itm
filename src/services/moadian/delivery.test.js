import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { deliveryEngine, simulationLedger, submissionLedger } from './delivery.js';
import { checkEnvelope } from './envelopeCheck.js';
import { createDeliveryClient } from './reader.js';

const draft = { _id:'1', companyId:'company', memory:'A11216' };
const packet = 'a.b.c.d.e';
test('no delivery client with live default transport', () => {
  assert.throws(() => createDeliveryClient({}));
  assert.throws(() => createDeliveryClient({}, fetch));
});

test('one claim even with concurrent submissions and lost reply', async () => {
  let sends = 0;
  const engine = deliveryEngine({ memory:draft.memory, send:async () => {
    sends++;
    throw Error('timeout');
  } }, simulationLedger());
  await assert.rejects(engine.submit({ ...draft, sentViaSepidar:true }, packet));
  const two = await Promise.all([engine.submit(draft,packet),engine.submit(draft,packet)]);
  assert.equal(two[0].uid,two[1].uid);
  assert.equal((await engine.submit(draft,packet)).status,'unknown');
  assert.equal(sends,1);
});

test('ignore mismatched or ambiguous replies and never downgrade terminal results', async () => {
  const ref = randomUUID();
  let replies = [];
  const client = { memory:draft.memory, send:async p => ({
    result:[{uid:p.header.requestTraceId, referenceNumber:ref}],
  }), inquire:async () => replies };
  const engine = deliveryEngine(client,simulationLedger());
  let row = await engine.submit(draft,packet);
  assert.equal(row.status,'pending');
  const ok = { uid:row.uid, referenceNumber:ref, fiscalId:draft.memory, status:'SUCCESS', data:{success:true,error:[]} };
  for (const list of [[],[ok,ok],[{...ok,uid:randomUUID()}],[{...ok,fiscalId:'OTHER1'}],
    [{...ok,referenceNumber:randomUUID()}],[{...ok,status:'NOT_FOUND'}],[{...ok,status:'TIMEOUT'}],
    [{...ok,data:{success:false}}]]) {
    replies = list;
    row = await engine.inquire(row);
    assert.equal(row.status,'unknown');
    assert.equal(row.reference,ref);
  }
  replies = [ok];
  const final = await engine.inquire(row);
  assert.equal(final.status,'accepted');
  replies = [];
  assert.equal((await engine.inquire(row)).status,'accepted');
  assert.equal((await engine.inquire(final)).status,'accepted');
});

test('temporary JWS/JWE, nonce, invoice POST, both lookup paths and explicit rejection', async () => {
  const invoice = { header:{taxid:'A1121604C220002F095011'}, body:[{sstt:'خدمت'}], payments:[] };
  for (const [scenario, expected] of Object.entries({success:'accepted', pending:'pending', reject:'rejected', lost:'accepted'})) {
    const { delivery } = await checkEnvelope(invoice, scenario);
    assert.deepEqual(delivery, {localOnly:true,status:expected,lookup:scenario==='lost'?'uid':'reference',
      receipt:scenario==='lost'?'unknown':'pending',errorCode:scenario==='reject'?'012802':null});
  }
});

test('restart after loss of receipt can only inquire using the first UID', async () => {
  let stored, sends = 0;
  const db = {
    async create([row]) {
      if (stored) throw Object.assign(Error('duplicate'), { code:11000 });
      stored = { ...row };
      return [stored];
    },
    findOne:query => ({ lean:() => query._id === stored._id ? stored : null }),
    findOneAndUpdate:(query,change) => ({ lean:() => {
      if (stored.revision !== query.revision) return null;
      Object.assign(stored,change.$set);
      stored.revision++;
      return stored;
    }}),
  };
  const worker = () => deliveryEngine({ memory:draft.memory,
    send:async () => { sends++; throw Error('lost'); },
    inquire:async row => [{ uid:row.uid, fiscalId:draft.memory, referenceNumber:randomUUID(),
      status:'SUCCESS', data:{success:true} }],
  },submissionLedger(db,'actor'));
  const first = await worker().submit(draft,packet);
  const restarted = worker();
  const recovered = await restarted.submit(draft,packet);
  assert.equal(first.uid,recovered.uid);
  assert.equal((await restarted.inquire(recovered)).status,'accepted');
  assert.equal(sends,1);
});
