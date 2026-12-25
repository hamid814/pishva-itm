import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {localKeyCheck} from './localKeyCheck.js';

test('local key check requests only public information and returns no payload',async()=>{
  const pair = ()=>generateKeyPairSync('rsa',{modulusLength:2048,
    publicKeyEncoding:{format:'pem',type:'spki'},privateKeyEncoding:{format:'pem',type:'pkcs8'}});
  const keys = pair(), server = pair();
  const entry = {algorithm:'RSA',purpose:1,id:'server',key:server.publicKey.split('\n').slice(1,-2).join('')};
  const invoice = {header:{taxid:'local-only'},body:[{sstt:'آب‌بها'}]};
  let calls = 0;
  const mock = publicKeys=>async(url,options)=>{
    calls++;
    assert.equal(url,'https://tp.tax.gov.ir/req/api/self-tsp/sync/GET_SERVER_INFORMATION');
    const {packet} = JSON.parse(options.body);
    assert.equal(packet.data,null);
    assert.equal(packet.dataSignature,'');
    assert.ok(!options.body.includes('local-only'));
    return Response.json({result:{packetType:'SERVER_INFORMATION',data:{publicKeys,serverTime:Date.now()}}});
  };
  assert.deepEqual(await localKeyCheck(invoice,keys,mock([entry])),{signed:true,encrypted:true,sent:false});
  assert.equal(calls,1);
  await assert.rejects(localKeyCheck(invoice,{...keys,publicKey:server.publicKey},mock([entry])),/Signature mismatch/);
  assert.equal(calls,1);
  await assert.rejects(localKeyCheck(invoice,keys,mock([])),/Invalid recipient/);
  await assert.rejects(localKeyCheck(invoice,keys,mock([entry,entry])),/Invalid recipient/);
});
