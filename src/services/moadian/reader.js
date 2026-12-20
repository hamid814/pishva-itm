// Read-only API v2, RC_TICS.IS_v1.5, pages 11, 17–18 and 42.
import { createPrivateKey, sign, X509Certificate } from 'node:crypto';

const base = 'https://tp.tax.gov.ir/requestsmanager/api/v2/';
export function createMoadianReader({ clientId, certificate, privateKey, passphrase }, request = fetch) {
  if (!/^[A-Z0-9]{6}$/.test(clientId ?? '')) throw new Error('Invalid fiscal ID');
  const cert = new X509Certificate(certificate);
  const key = createPrivateKey({ key: privateKey, passphrase });
  if (key.asymmetricKeyType !== 'rsa' || !cert.checkPrivateKey(key))
    throw new Error('Expected matching RSA credentials');

  async function get(resource, token) {
    const headers = { Accept: 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await request(base + resource, {
      method: 'GET', headers, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) throw new Error(resource + ' HTTP ' + res.status);
    const data = await res.json();
    if (!data || typeof data !== 'object' || Array.isArray(data) || data.errors?.length)
      throw new Error('Invalid ' + resource + ' response');
    return data;
  }

  async function authenticated(resource) {
    const now = Date.now();
    if (now < Date.parse(cert.validFrom) || now >= Date.parse(cert.validTo))
      throw new Error('Certificate outside validity period');
    const { nonce } = await get('nonce');
    if (typeof nonce !== 'string' || !nonce.trim()) throw new Error('Missing nonce');
    const encode = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
    const header = encode({
      alg: 'RS256', x5c: [cert.raw.toString('base64')],
      sigT: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'), crit: ['sigT'],
    });
    const body = header + '.' + encode({ nonce, clientId });
    const signature = sign('RSA-SHA256', Buffer.from(body), key).toString('base64url');
    return get(resource, body + '.' + signature);
  }

  return {
    async serverInformation() {
      const info = await authenticated('server-information');
      if (!Number.isSafeInteger(info.serverTime) || !Array.isArray(info.publicKeys) ||
          !info.publicKeys.some(k => k?.algorithm === 'RSA' && k.purpose === 1 && k.id && k.key))
        throw new Error('Invalid server information');
      return info;
    },
    async fiscalInformation() {
      const info = await authenticated('fiscal-information?memoryId=' + clientId);
      if (info.nameTrade !== clientId || !info.fiscalStatus)
        throw new Error('Invalid fiscal information');
      return info;
    },
  };
}
