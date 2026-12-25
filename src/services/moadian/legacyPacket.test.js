import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, privateDecrypt, createDecipheriv, verify } from 'node:crypto';
import { normalizeV1, buildLegacyRequest, rehearseLegacyPacket } from './legacyPacket.js';

test('v1 table 1, empty fields, hashes and stable array order',()=>{
  assert.equal(normalizeV1({k2:'v1',k4:'v2',k3:{k1:'v4',k5:'v5'}}),'v1#v4#v5#v2');
  assert.equal(normalizeV1({z:[],b:'a#b',a:[2,1,null,'',false]}),'2#1#####false#a##b');
  assert.throws(()=>normalizeV1({amount:NaN}));
});

test('round trip a v1 packet, verify both signatures and restrict rehearsal traffic',async()=>{
  const server = generateKeyPairSync('rsa',{modulusLength:4096});
  const signer = generateKeyPairSync('rsa',{modulusLength:2048});
  const keys = {privateKey:signer.privateKey.export({type:'pkcs8',format:'pem'})};
  const info = {serverTime:Date.now(),publicKeys:[{purpose:1,algorithm:'RSA',id:'local',
    key:server.publicKey.export({type:'spki',format:'der'}).toString('base64')}]};
  const invoice = {header:{taxid:'DEF5GH0481F000000000C2'},body:[{sstt:'آب‌بها',am:1}],payments:[]};
  const {headers,body} = buildLegacyRequest(invoice,keys,info,'demo');
  const [p] = body.packets;
  assert.equal(p.fiscalId,'DEF5GH');
  assert.equal(p.packetType,'INVOICE.V01');
  assert.equal(headers.Authorization,'Bearer demo');
  const signatureOk = (msg,sig)=>verify('RSA-SHA256',Buffer.from(msg),signer.publicKey,Buffer.from(sig,'base64'));
  assert.ok(signatureOk('1#آب‌بها#DEF5GH0481F000000000C2',p.dataSignature));
  assert.ok(signatureOk(['demo',p.data,p.dataSignature,p.encryptionKeyId,p.fiscalId,p.iv,p.packetType,
    false,p.symmetricKey,p.uid,headers.requestTraceId,headers.timestamp].join('#'),body.signature));
  const secret = privateDecrypt({key:server.privateKey,oaepHash:'sha256'},Buffer.from(p.symmetricKey,'base64'));
  const aes = Buffer.from(secret.toString(),'hex');
  const decipher = createDecipheriv('aes-256-gcm',aes,Buffer.from(p.iv,'hex'));
  const data = Buffer.from(p.data,'base64');
  decipher.setAuthTag(data.subarray(-16));
  const plain = Buffer.concat([decipher.update(data.subarray(0,-16)),decipher.final()]);
  assert.deepEqual(JSON.parse(plain.map((x,i)=>x^aes[i%32]).toString()),invoice);
  let calls = 0;
  const result = await rehearseLegacyPacket(invoice,keys,async(url,options)=>{
    calls++;
    assert.equal(url,'https://tp.tax.gov.ir/req/api/self-tsp/sync/GET_SERVER_INFORMATION');
    assert.equal(JSON.parse(options.body).packet.data,null);
    assert.ok(!options.body.includes(invoice.header.taxid));
    return Response.json({result:{packetType:'SERVER_INFORMATION',data:info}});
  });
  assert.equal(calls,1);
  assert.deepEqual(result,{type:'INVOICE.V01',bytes:data.length,sent:false});
  assert.throws(()=>buildLegacyRequest(invoice,keys,{publicKeys:[]},'demo'));
});
