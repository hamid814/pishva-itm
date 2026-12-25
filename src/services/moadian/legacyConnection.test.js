import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync, verify} from 'node:crypto';
import {checkLegacyConnection} from './legacyConnection.js';
import {preflight} from './preflight.js';

const {publicKey,privateKey} = generateKeyPairSync('rsa',{modulusLength:2048});
const config = {clientId:'A11216',companyNationalId:'12345678901',economicCode:'01234567890',
  passphrase:'test-only-password',privateKey:privateKey.export({format:'pem',type:'pkcs8',
    cipher:'aes-256-cbc',passphrase:'test-only-password'})};
const ok = (packetType,data)=>Response.json({result:{packetType,data}});
const server = ()=>ok('SERVER_INFORMATION',{serverTime:1798235626687,
  publicKeys:[{algorithm:'RSA',purpose:1,id:'test',key:'test'}]});
const token = 'secret-token';
const info = {nameTrade:config.clientId,fiscalStatus:'ACTIVE',economicCode:config.economicCode};
function mock(data=info) {
  const calls = [];
  const request = async (url,options)=>{
    const {packet,signature}=JSON.parse(options.body);
    const {timestamp,requestTraceId,Authorization}=options.headers;
    calls.push(packet.packetType);
    assert.equal(url,'https://tp.tax.gov.ir/req/api/self-tsp/sync/'+packet.packetType);
    assert.equal(options.redirect,'error');
    assert.equal(options.method,'POST');
    assert(!options.body.includes('PRIVATE KEY'));
    if (packet.packetType==='GET_SERVER_INFORMATION') {
      assert(!signature && !Authorization);
      return server();
    }
    const login = packet.packetType==='GET_TOKEN';
    // Independent v1 GET_TOKEN example (B4X thread 160190, post 17).
    const example = 'A2HGE9#########GET_TOKEN#1711940931865#false###1711940931865##';
    const expected = login ? example.replace('A2HGE9',config.clientId)
      .replace('1711940931865',requestTraceId).replace('1711940931865',timestamp)
      : token+'#######A11216###GET_FISCAL_INFORMATION#'+requestTraceId+'#false###'+timestamp+'##';
    assert(verify('RSA-SHA256',Buffer.from(expected),publicKey,Buffer.from(signature,'base64')));
    if (login) {
      assert.equal(packet.data.username,'A11216');
      assert(!Authorization);
      return ok('TOKEN_RESULT',{token});
    }
    assert.equal(packet.fiscalId,'A11216');
    assert.equal(Authorization,'Bearer '+token);
    return ok('FISCAL_INFORMATION',data);
  };
  return {calls,request};
}

test('signed read-only requests use one ephemeral token',async()=>{
  const {request,calls}=mock();
  const result=await checkLegacyConnection(config,request);
  assert.deepEqual(result,{verified:true,server:true,authenticated:true,memory:true,active:true,owner:'match'});
  assert.deepEqual(calls,['GET_SERVER_INFORMATION','GET_TOKEN','GET_FISCAL_INFORMATION']);
});
test('token success does not imply matching owner or active memory',async()=>{
  for (const [changes,reason] of [[{economicCode:null},'V1_NO_OWNER'],[{nationalId:'00000000001'},'V1_OWNER'],
    [{economicCode:'99999999999'},'V1_OWNER'],[{nameTrade:'ABC123'},'V1_MEMORY'],[{fiscalStatus:'INACTIVE'},'MEMORY_NOT_ACTIVE']]) {
    const result=await checkLegacyConnection(config,mock({...info,...changes}).request);
    assert.equal(result.reason,reason);
    assert.equal(result.authenticated,true);
    assert.equal(result.verified,false);
  }
});
test('rejections do not leak upstream messages or trigger retries',async()=>{
  let n=0;
  const result=await checkLegacyConnection(config,async()=>++n===1?server():
    Response.json({errors:[{code:5012,message:token}]},{status:401}));
  assert.equal(n,2);
  assert.equal(result.code,'5012');
  assert.equal(result.reason,'V1_TOKEN');
  assert(!JSON.stringify(result).includes(token));
  assert.equal((await checkLegacyConnection({...config,passphrase:'wrong'},async()=>{n++})).reason,'BAD_KEY');
  assert.equal(n,2);
});
test('version one preflight never requests a token',async()=>{
  const {request,calls}=mock();
  assert.equal((await preflight({...config,version:'v1'},request)).network,'ok');
  assert.deepEqual(calls,['GET_SERVER_INFORMATION']);
});

test('4011 is reported without exposing response details or retrying',async()=>{
  let count=0;
  const report=await checkLegacyConnection(config,async()=>++count===1?server():
    Response.json({errors:[{errorCode:'4011',detail:token}]},{status:401}));
  assert.equal(count,2);
  assert.equal(report.code,'4011');
  assert.equal(report.authenticated,false);
  assert(!JSON.stringify(report).includes(token));
});

test('memory signature binds the token and a 4011 after login stays a memory error', async()=>{
  const {request,calls}=mock();
  const report=await checkLegacyConnection(config,async(url,options)=>{
    const response=await request(url,options);
    if (!url.endsWith('/GET_FISCAL_INFORMATION')) return response;
    const {signature}=JSON.parse(options.body);
    const {timestamp, requestTraceId}=options.headers;
    const raw=options.headers.Authorization.slice(7);
    const fields='#######A11216###GET_FISCAL_INFORMATION#'+requestTraceId+'#false###'+timestamp+'##';
    for (const prefix of ['Bearer '+raw,'another-token']) {
      assert(!verify('RSA-SHA256',Buffer.from(prefix+fields),publicKey,Buffer.from(signature,'base64')));
    }
    return Response.json({errors:[{code:4011,detail:raw}]},{status:401});
  });
  assert.equal(report.authenticated,true);
  assert.equal(report.reason,'V1_MEMORY');
  assert.equal(report.code,'4011');
  assert(!JSON.stringify(report).includes(token));
  assert.equal(calls.length,3);
});
