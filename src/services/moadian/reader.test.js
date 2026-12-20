import { checkMoadianConnection } from './checkConnection.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verify } from 'node:crypto';
import { createMoadianReader } from './reader.js';

test('read-only API with temporary credentials and simulated transport', async t => {
  const cwd = mkdtempSync(join(tmpdir(), 'nima-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  execFileSync('openssl', ['req','-x509','-newkey','rsa:2048','-nodes','-keyout','key','-out','cert','-subj','/CN=test','-days','1'], { cwd, stdio: 'ignore' });
  const certificate = readFileSync(join(cwd, 'cert'));
  const config = { certificate, privateKey: readFileSync(join(cwd, 'key')), clientId: 'ABC123' };
  let n = 0;
  let status = 'ACTIVE';
  const companyNationalId = '12345678901';
  const transport = async (url, opts) => {
    assert.equal(opts.method, 'GET');
    assert.equal(opts.redirect, 'error');
    if (url.endsWith('/nonce')) {
      assert.equal(opts.headers.Authorization, undefined);
      return Response.json({nonce: String(++n)});
    }

    const [h,p,s] = opts.headers.Authorization.slice(7).split('.');
    assert.ok(verify('RSA-SHA256', Buffer.from(h+'.'+p), certificate, Buffer.from(s,'base64url')));
    assert.deepEqual(JSON.parse(Buffer.from(p,'base64url')), {nonce:String(n), clientId:'ABC123'});
    const header = JSON.parse(Buffer.from(h, 'base64url'));
    assert.deepEqual(header.crit, ['sigT']);
    assert.equal(header.alg, 'RS256');
    assert.ok(header.sigT.endsWith('Z'));
    if (url.endsWith('/fiscal-information?memoryId=ABC123'))
      return Response.json({nameTrade: 'ABC123', fiscalStatus: status, nationalId: companyNationalId});
    assert.ok(url.endsWith('/server-information'));
    return Response.json({serverTime: n, publicKeys: [{algorithm:'RSA', purpose:1, id:'mock', key:'mock'}]});
  };
  const reader = createMoadianReader(config, transport);
  assert.equal((await reader.serverInformation()).serverTime, 1);
  assert.equal((await reader.serverInformation()).serverTime, 2);
  assert.equal((await reader.fiscalInformation()).fiscalStatus, 'ACTIVE');
  assert.equal(n, 3);
  const check = changes => checkMoadianConnection({ ...config, companyNationalId, ...changes }, transport);
  assert.equal((await check({certificate:null})).reason, 'CERTIFICATE_REQUIRED');
  assert.equal(n, 3);
  assert.deepEqual(await check(), {verified:true});
  assert.equal((await check({companyNationalId:'00000000001'})).reason, 'OWNER_MISMATCH');
  status = 'INACTIVE';
  assert.equal((await check()).reason, 'MEMORY_NOT_ACTIVE');
  const bad = createMoadianReader(config, async () => Response.json({nonce:'test', nameTrade:'OTHER1', fiscalStatus:'ACTIVE'}));
  await assert.rejects(bad.serverInformation(), /Invalid server/);
  await assert.rejects(bad.fiscalInformation(), /Invalid fiscal/);
  await assert.rejects(createMoadianReader(config, async () => Response.json({})).serverInformation(), /Missing nonce/);
  await assert.rejects(createMoadianReader(config, async () => new Response(null,{status:403})).serverInformation(), /403/);
});
