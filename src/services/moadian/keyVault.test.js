import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync, randomBytes, sign, verify} from 'node:crypto';
import {masterReady, prepareKeys, sealKeys, openKeys} from './keyVault.js';

const passphrase = 'local-test-password';
const {privateKey,publicKey} = generateKeyPairSync('rsa',{modulusLength:2048,
  privateKeyEncoding:{type:'pkcs8',format:'pem',cipher:'aes-256-cbc',passphrase},
  publicKeyEncoding:{type:'spki',format:'pem'}});
const id = '12345678901:A11216';
const keys = prepareKeys({privateKey,publicKey,passphrase});
const master = randomBytes(32).toString('hex');

test('only encrypted material persists, restored key signs with original public key',()=>{
  process.env.MOADIAN_MASTER_KEY = master;
  const sealed = sealKeys(keys,id,1);
  assert.notEqual(sealed,sealKeys(keys,id,1));
  assert(!Buffer.from(sealed,'base64').includes('PRIVATE KEY'));
  const restored = openKeys({_id:id,revision:1,sealed});
  assert.equal(restored.passphrase,undefined);
  const bytes = randomBytes(24);
  assert(verify('sha256',bytes,publicKey,sign('sha256',bytes,restored.privateKey)));
});
test('wrong scope, revision, tampering or wrong master fail closed',()=>{
  process.env.MOADIAN_MASTER_KEY = master;
  const row = {_id:id,revision:1,sealed:sealKeys(keys,id,1)};
  const changed = Buffer.from(row.sealed,'base64');
  changed[30] ^= 1;
  for (const patch of [{_id:id+'X'},{revision:2},{sealed:changed.toString('base64')}])
    assert.throws(()=>openKeys({...row,...patch}));
  process.env.MOADIAN_MASTER_KEY = randomBytes(32).toString('hex');
  assert.throws(()=>openKeys(row));
  delete process.env.MOADIAN_MASTER_KEY;
  assert.equal(masterReady(),false);
  assert.throws(()=>sealKeys(keys,id,1));
});
test('rejects invalid import before activating',()=>{
  assert.throws(()=>prepareKeys({privateKey,passphrase:'incorrect'}));
  assert.throws(()=>prepareKeys({privateKey,passphrase,certificate:'invalid'}));
  const other = generateKeyPairSync('rsa',{modulusLength:2048});
  assert.throws(()=>prepareKeys({privateKey,passphrase,publicKey:other.publicKey.export({format:'pem',type:'spki'})}));
});
