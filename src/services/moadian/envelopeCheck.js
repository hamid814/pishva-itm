import { simulateDelivery } from './simulateDelivery.js';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { X509Certificate, webcrypto } from 'node:crypto';
import { sealInvoice } from './invoiceEnvelope.js';

const { subtle } = webcrypto;
const decode = s => Buffer.from(s, 'base64url');
let running = false;

// Only synthetic credentials. Nothing from the active signing configuration is used.
export async function checkEnvelope(invoice, scenario) {
  if (running) throw Error('Check in progress');
  running = true;
  try {
    const { stdout } = await promisify(execFile)('openssl', ['req', '-newkey', 'rsa:2048',
      '-x509', '-nodes', '-days', '1', '-subj', '/CN=NIMA-local-test', '-keyout', '-'],
    { timeout: 12000, maxBuffer: 32768 });
    const certificate = stdout.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/)[0];
    const privateKey = stdout.match(/-----BEGIN (?:RSA )?PRIVATE KEY-----[\s\S]+?-----END (?:RSA )?PRIVATE KEY-----/)[0];
    const pair = await subtle.generateKey({ name: 'RSA-OAEP', modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, false, ['encrypt','decrypt']);
    const key = Buffer.from(await subtle.exportKey('spki', pair.publicKey)).toString('base64');
    const envelope = sealInvoice(invoice, { certificate, privateKey }, {
      publicKeys: [{ id: 'local-only', key, algorithm: 'RSA', purpose: 1 }],
    });
    const [aad, wrapped, iv, ciphertext, tag] = envelope.split('.');
    const header = JSON.parse(decode(aad));
    if (header.alg !== 'RSA-OAEP-256' || header.enc !== 'A256GCM' || header.kid !== 'local-only' ||
        decode(iv).length !== 12 || decode(tag).length !== 16) throw Error('Invalid JWE');
    const raw = await subtle.decrypt('RSA-OAEP', pair.privateKey, decode(wrapped));
    const aes = await subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
    new Uint8Array(raw).fill(0);
    const clear = await subtle.decrypt({ name: 'AES-GCM', iv: decode(iv),
      additionalData: Buffer.from(aad, 'ascii'), tagLength: 128 }, aes,
    Buffer.concat([decode(ciphertext), decode(tag)]));
    const [meta, payload, signature] = Buffer.from(clear).toString('ascii').split('.');
    const cert = new X509Certificate(certificate);
    const h = JSON.parse(decode(meta));
    const verifier = await subtle.importKey('spki', cert.publicKey.export({ type:'spki', format:'der' }),
      { name:'RSASSA-PKCS1-v1_5', hash:'SHA-256' }, false, ['verify']);
    if (h.alg !== 'RS256' || h.x5c?.[0] !== cert.raw.toString('base64') ||
        h.crit?.[0] !== 'sigT' || !Number.isFinite(Date.parse(h.sigT)) ||
        !await subtle.verify('RSASSA-PKCS1-v1_5', verifier, decode(signature), Buffer.from(meta + '.' + payload)) ||
        decode(payload).toString('utf8') !== JSON.stringify(invoice)) throw Error('Invalid JWS');
    const check = { localOnly: true, verified: true };
    if (scenario) check.delivery = await simulateDelivery({
      certificate, privateKey, clientId: invoice.header.taxid.slice(0, 6),
    }, envelope, scenario);
    return check;
  } finally {
    running = false;
  }
}
