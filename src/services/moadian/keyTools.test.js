import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createPrivateKey, createPublicKey } from 'node:crypto';
import { prepare } from './keyTools.js';

test('encrypted key, signed CSR, import and certificate match', async t => {
  const id = '12345678901';
  const password = 'example-test-password';
  const input = { mode: 'generate', organization: 'Test', unit: 'شرکت تست', commonName: 'Example [Stamp]', password };
  const out = await prepare(input, id);
  assert.match(out.encryptedKey, /BEGIN ENCRYPTED PRIVATE KEY/);
  const key = createPrivateKey({ key: out.encryptedKey, passphrase: password });
  const pub = execFileSync('openssl', ['req','-verify','-pubkey','-noout'], { input: out.request, encoding: 'utf8' });
  assert.equal(pub.slice(pub.indexOf('-----BEGIN')).trim(), out.publicKey.trim());
  assert.equal(createPublicKey(key).export({format:'pem',type:'spki'}),out.publicKey);
  const imported = { ...input, mode:'import', key:out.encryptedKey };
  assert.equal((await prepare(imported,id)).encryptedKey, undefined);
  await assert.rejects(prepare({ ...imported, password:'wrong' },id));
  await assert.rejects(prepare({ ...imported, unit:'x/CN=fake' },id));
  const cwd = mkdtempSync(join(tmpdir(),'nima-test-'));
  t.after(() => rmSync(cwd,{recursive:true,force:true}));
  writeFileSync(join(cwd,'key'),out.encryptedKey);
  const cert = execFileSync('openssl',['req','-x509','-new','-key','key','-passin','stdin','-subj','/CN=test','-days','1'],
    { cwd, input:password+'\n', encoding:'utf8' });
  const check = { ...imported, mode:'check', cert };
  const result = await prepare(check,id);
  assert.ok(result.matches && result.inDate);
  const other = await prepare(input,id);
  assert.equal((await prepare({...check,key:other.encryptedKey},id)).matches,false);
});
