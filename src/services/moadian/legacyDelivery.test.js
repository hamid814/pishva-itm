import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,randomUUID,verify} from 'node:crypto';
import {eligible,submitLegacy,inquireLegacy,inquiryPatch} from './legacyDelivery.js';
import {simulationLedger} from './delivery.js';
import {makeTaxId} from './taxId.js';

const signer=generateKeyPairSync('rsa',{modulusLength:2048});
const server=generateKeyPairSync('rsa',{modulusLength:4096});
const config={clientId:'A11216',companyNationalId:'12345678901',economicCode:'12345678901',
  privateKey:signer.privateKey.export({type:'pkcs8',format:'pem'})};
const header={...makeTaxId(config.clientId,1798239453171,1),inty:1,inp:1,ins:1,tins:config.economicCode,tbill:100};
const draft={_id:'demo',status:'draft',companyId:config.companyNationalId,total:100,
  allocation:{memory:config.clientId,taxid:header.taxid,serial:1,invoice:{header,body:[{am:1}],payments:[]}}};
const input={confirm:true,taxid:header.taxid};

function transport(mode) {
  const state={count:0,reference:randomUUID()};
  const reply=(packetType,data)=>Response.json({result:{packetType,data}});
  state.request=async(url,options)=>{
    const {packet,packets,signature}=JSON.parse(options.body);
    assert.equal(options.redirect,'error');
    if (url.endsWith('/GET_SERVER_INFORMATION')) return reply('SERVER_INFORMATION',{serverTime:Date.now(),
      publicKeys:[{id:'one',algorithm:'RSA',purpose:1,key:server.publicKey.export({type:'spki',format:'der'}).toString('base64')}]});
    if (url.endsWith('/GET_TOKEN')) return reply('TOKEN_RESULT',{token:'mock-token'});
    assert.equal(options.headers.Authorization,'Bearer mock-token');
    if (url.endsWith('/GET_FISCAL_INFORMATION')) return reply('FISCAL_INFORMATION',{
      nameTrade:config.clientId,nationalId:mode==='wrong'?'99999999999':config.companyNationalId,fiscalStatus:'ACTIVE'});
    if (url.endsWith('/sync/INQUIRY_BY_UID')) {
      assert.deepEqual(packet.data,[{uid:state.uid,fiscalId:config.clientId}]);
      const {requestTraceId,timestamp}=options.headers;
      const msg=['mock-token',config.clientId,state.uid,'#','#','#','#','INQUIRY_BY_UID',requestTraceId,false,'#',timestamp,'#'].join('#');
      assert.ok(verify('RSA-SHA256',Buffer.from(msg),signer.publicKey,Buffer.from(signature,'base64')));
      return reply('INQUIRY_RESULT',[{uid:state.uid,referenceNumber:state.reference,fiscalId:config.clientId,
        status:'SUCCESS',data:{taxResult:'SUCCESS'}}]);
    }
    assert.equal(url,'https://tp.tax.gov.ir/req/api/self-tsp/async/normal-enqueue');
    state.uid=packets[0].uid;
    state.count++;
    if (mode==='lost') throw Error('timeout');
    return Response.json({result:[{uid:mode==='mismatch'?randomUUID():state.uid,referenceNumber:state.reference}]});
  };
  return state;
}
test('frozen taxid, explicit approval, Sepidar and ownership gates',async()=>{
  for (const body of [{},{...input,confirm:false},{...input,taxid:'wrong'}])
    assert.equal(eligible(draft,config,body),false);
  assert.equal(eligible({...draft,sentViaSepidar:true},config,input),false);
  assert.equal(eligible({...draft,allocation:null},config,input),false);
  const api=transport('wrong');
  await assert.rejects(submitLegacy(draft,config,input,simulationLedger(),api.request));
  assert.equal(api.count,0);
});
for (const mode of ['ok','lost','mismatch']) test('one enqueue and recover by UID: '+mode,async()=>{
  const api=transport(mode),ledger=simulationLedger();
  const send=()=>submitLegacy(draft,config,input,ledger,api.request);
  await Promise.all([send(),send()]);
  const row=await send();
  assert.equal(api.count,1);
  assert.equal(row.uid,api.uid);
  assert.equal(row.status,mode==='ok'?'pending':'unknown');
  const final=await inquireLegacy(row,config,ledger,api.request);
  assert.equal(final.status,'accepted');
  assert.equal(final.reference,api.reference);
  assert.equal((await send()).status,'accepted');
  assert.equal(api.count,1);
});
test('refuse foreign or conflicting results and retain rejection codes',()=>{
  const row={uid:randomUUID(),reference:randomUUID(),memory:config.clientId};
  const item={uid:row.uid,referenceNumber:row.reference,fiscalId:row.memory,status:'FAILED',data:{taxResult:'invalid.id'}};
  const patch=change=>inquiryPatch(row,{packetType:'INQUIRY_RESULT',data:[{...item,...change}]});
  assert.equal(patch({}).status,'rejected');
  assert.equal(patch({}).errorCode,'invalid.id');
  for(const change of [{referenceNumber:randomUUID()},{fiscalId:'BAD'},{uid:randomUUID()},{status:'SUCCESS'}])
    assert.equal(patch(change).status,'unknown');
});

test('recover a missing receipt by UID, including compact uppercase UUID and opaque reference',()=>{
  const row={uid:randomUUID(),memory:'A11216'};
  const item={uid:row.uid.replaceAll('-','').toUpperCase(),fiscalId:row.memory,
    referenceNumber:'00012345678901234567',status:'SUCCESS',data:{success:true}};
  const patch=change=>inquiryPatch(row,{packetType:'INQUIRY_RESULT',data:[{...item,...change}]});
  assert.deepEqual(patch({}),{status:'accepted',reference:item.referenceNumber,errorCode:null});
  assert.equal(patch({uid:randomUUID()}).errorCode,'INQUIRY_UID_MISMATCH');
  assert.equal(patch({fiscalId:null}).errorCode,'INQUIRY_MEMORY_MISMATCH');
  for(const referenceNumber of [null,undefined,'',{},9007199254740992,'not a reference'])
    assert.equal(patch({referenceNumber}).errorCode,'INQUIRY_REFERENCE_INVALID');
  assert.equal(patch({status:'IN_PROGRESS'}).status,'pending');
});
