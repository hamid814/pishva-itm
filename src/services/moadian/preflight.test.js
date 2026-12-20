import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { preflight } from './preflight.js';

const make = () => generateKeyPairSync('rsa',{modulusLength:2048,
  privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}});
const keys = make();
test('network probe needs no certificate or memory and discloses no credentials', async()=>{
  let calls = 0;
  const report = await preflight(keys,async(url,options)=>{
    calls++;
    assert.equal(url,'https://tp.tax.gov.ir/requestsmanager/api/v2/nonce');
    assert.equal(options.method,'GET');
    assert.equal(options.redirect,'error');
    assert.deepEqual(options.headers,{Accept:'application/json'});
    assert.equal(options.body,undefined);
    return Response.json({nonce:'private challenge'});
  });
  assert.equal(calls,1);
  assert.deepEqual(report,{network:'ok',key:'ok',pair:'ok',certificate:'missing'});
});
test('network and credential failures remain independent', async()=>{
  const result = await preflight({...keys,publicKey:make().publicKey,certificate:'bad'},async()=>Response.json({}));
  assert.deepEqual(result,{network:'invalid',key:'ok',pair:'mismatch',certificate:'invalid'});
  assert.equal((await preflight({},async()=>new Response(null,{status:403}))).network,'http');
  const timeout = await preflight({privateKey:'bad',publicKey:keys.publicKey},async()=>{throw new DOMException('secret','TimeoutError');});
  assert.deepEqual(timeout,{network:'timeout',key:'invalid',pair:'unchecked',certificate:'missing'});
});
