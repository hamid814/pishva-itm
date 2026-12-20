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
  const reader = createMoadianReader(config, async (url, opts) => {
    assert.equal(opts.method, 'GET');
    assert.equal(opts.redirect, 'error');
    if (url.endsWith('/nonce')) {
      assert.equal(opts.headers.Authorization, undefined);
      return Response.json({nonce: String(++n)});
    }
    assert.ok(url.endsWith('/server-information'));
    const [h,p,s] = opts.headers.Authorization.slice(7).split('.');
    assert.ok(verify('RSA-SHA256', Buffer.from(h+'.'+p), certificate, Buffer.from(s,'base64url')));
    assert.deepEqual(JSON.parse(Buffer.from(p,'base64url')), {nonce:String(n), clientId:'ABC123'});
    return Response.json({serverTime: n});
  });
  assert.equal((await reader.serverInformation()).serverTime, 1);
  assert.equal((await reader.serverInformation()).serverTime, 2);
  await assert.rejects(createMoadianReader(config, async () => Response.json({})).serverInformation(), /Missing nonce/);
  await assert.rejects(createMoadianReader(config, async () => new Response(null,{status:403})).serverInformation(), /403/);
});
