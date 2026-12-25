import { legacyProbe } from './legacyConnection.js';
import { createPrivateKey, createPublicKey, X509Certificate } from 'node:crypto';
import { probeNetwork } from './reader.js';

export async function preflight({ privateKey, publicKey, certificate, passphrase, version }, request) {
  const report = { network:await (version === 'v1' ? legacyProbe : probeNetwork)(request), key:'missing', pair:'missing', certificate:'missing' };
  let key;
  if (privateKey) {
    try {
      key = createPrivateKey({ key:privateKey, passphrase });
      if (key.asymmetricKeyType !== 'rsa') throw new Error();
      report.key = 'ok';
    } catch { key = null; report.key = 'invalid'; }
  }
  if (publicKey) {
    try {
      if (!/^-----BEGIN (RSA )?PUBLIC KEY-----/.test(publicKey)) throw new Error();
      const pub = createPublicKey(publicKey);
      report.pair = !key ? 'unchecked' : pub.equals(createPublicKey(key)) ? 'ok' : 'mismatch';
    } catch { report.pair = 'invalid'; }
  }
  if (certificate) {
    try {
      const cert = new X509Certificate(certificate);
      const now = Date.now();
      report.certificate = now < Date.parse(cert.validFrom) || now >= Date.parse(cert.validTo)
        ? 'outOfDate' : !key ? 'unchecked' : cert.checkPrivateKey(key) ? 'ok' : 'mismatch';
    } catch { report.certificate = 'invalid'; }
  }
  return report;
}
