// Read-only API v2, RC_TICS.IS_v1.5, pages 11, 17–18 and 42.
import { createPrivateKey, sign, X509Certificate } from 'node:crypto';

const base = 'https://tp.tax.gov.ir/requestsmanager/api/v2/';
// Connectivity only. Never return the challenge or attach credentials.
export async function probeNetwork(request = fetch) {
  try {
    const response = await request(base + 'nonce', {
      method:'GET', headers:{Accept:'application/json'}, redirect:'error',
      cache:'no-store', signal:AbortSignal.timeout(12000),
    });
    if (!response.ok) return 'http';
    const data = await response.json().catch(()=>null);
    return typeof data?.nonce === 'string' && data.nonce.trim() && !data.errors?.length ? 'ok' : 'invalid';
  } catch (error) {
    return error?.name === 'TimeoutError' ? 'timeout' : 'offline';
  }
}

function session({ clientId, certificate, privateKey, passphrase }, request) {
  if (!/^[A-Z0-9]{6}$/.test(clientId ?? '')) throw new Error('Invalid fiscal ID');
  const cert = new X509Certificate(certificate);
  const key = createPrivateKey({ key: privateKey, passphrase });
  if (key.asymmetricKeyType !== 'rsa' || !cert.checkPrivateKey(key))
    throw new Error('Expected matching RSA credentials');

  async function get(resource, token, body) {
    const headers = { Accept: 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await request(base + resource, {
      method: body ? 'POST' : 'GET', headers: body ? { ...headers, 'Content-Type': 'application/json' } : headers,
      ...(body && { body: JSON.stringify(body) }), redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) throw new Error(resource + ' HTTP ' + res.status);
    const data = await res.json();
    if (!data || typeof data !== 'object' || Array.isArray(data) !== resource.startsWith('inquiry-by-') || data.errors?.length)
      throw new Error('Invalid ' + resource + ' response');
    return data;
  }

  async function authenticated(resource, packet) {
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
    return get(resource, body + '.' + signature, packet);
  }

  return authenticated;
}

export function createMoadianReader(config, request = fetch) {
  const { clientId } = config;
  const authenticated = session(config, request);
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

// No default network transport for invoice requests.
export function createDeliveryClient(config, transport) {
  if (typeof transport !== 'function' || transport === globalThis.fetch)
    throw Error('Live submission disabled');
  const authenticated = session(config, transport);
  return {
    memory: config.clientId,
    send: packet => authenticated('invoice', [packet]),
    inquire({ reference, uid, startedAt }) {
      const params = new URLSearchParams(reference ? { referenceIds: reference } :
        { uidList: uid, fiscalId: config.clientId });
      if (Date.now() - startedAt >= 23 * 3600000) {
        params.set('start', new Date(startedAt - 60000).toISOString());
        params.set('end', new Date(startedAt + 86340000).toISOString());
      }
      return authenticated((reference ? 'inquiry-by-reference-id?' : 'inquiry-by-uid?') + params);
    },
  };
}
