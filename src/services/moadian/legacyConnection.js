import { createPrivateKey, randomUUID, sign } from 'node:crypto';

// RC_TICS.IS v1 synchronous self-tsp requests only. No invoice or arbitrary payload.
const base = 'https://tp.tax.gov.ir/req/api/self-tsp/sync/';
const responses = {
  GET_SERVER_INFORMATION:'SERVER_INFORMATION',
  GET_TOKEN:'TOKEN_RESULT',
  GET_FISCAL_INFORMATION:'FISCAL_INFORMATION',
};

async function query(request, packetType, id, key, token) {
  const requestTraceId = randomUUID();
  const timestamp = String(Date.now());
  const headers = { requestTraceId, timestamp, 'Content-Type':'application/json' };
  const packet = {
    uid:null, packetType, retry:false, data:packetType === 'GET_TOKEN' ? {username:id} : null,
    encryptionKeyId:'', symmetricKey:'', iv:'',
    fiscalId:packetType === 'GET_FISCAL_INFORMATION' ? id : '', dataSignature:'',
  };
  const body = { time:1, packet };
  if (key) {
    // v1 sync: sort packet fields and trace headers together. Envelope time is not signed.
    const values = [packet.data?.username, packet.dataSignature, packet.encryptionKeyId,
      packet.fiscalId, packet.iv, packetType, requestTraceId, packet.retry,
      packet.symmetricKey, timestamp, packet.uid];
    // Authorization sorts before data. Sign the raw token, not the HTTP Bearer prefix.
    if (token) values.unshift(token);
    const message = values.map(v => v == null || v === '' ? '#' : String(v).replaceAll('#', '##')).join('#');
    body.signature = sign('RSA-SHA256', Buffer.from(message), key).toString('base64');
  }
  if (token) headers.Authorization = 'Bearer ' + token;
  const response = await request(base + packetType, {
    method:'POST', headers, body:JSON.stringify(body), redirect:'error',
    cache:'no-store', signal:AbortSignal.timeout(12000),
  });
  const reply = await response.json().catch(()=>null);
  if (!response.ok || reply?.errors?.length || reply?.result?.packetType !== responses[packetType]) {
    const issue = reply?.errors?.[0] ?? reply?.result?.data?.[0];
    const code = issue?.code ?? issue?.errorCode;
    const err = new Error('Legacy request failed');
    if (/^\d{3,6}$/.test(String(code))) err.remoteCode = String(code);
    if (!response.ok) err.http = response.status;
    throw err;
  }
  return reply.result.data;
}

export async function legacyProbe(request = fetch) {
  try {
    const data = await query(request,'GET_SERVER_INFORMATION');
    return Number.isSafeInteger(data?.serverTime) && Array.isArray(data.publicKeys) &&
      data.publicKeys.some(k=>k?.algorithm==='RSA' && k.purpose===1 && k.id && k.key) ? 'ok' : 'invalid';
  } catch (e) {
    return e.http ? 'http' : e.name === 'TimeoutError' ? 'timeout' : 'offline';
  }
}

export function checkLegacyConnection(config, request = fetch) {
  return authenticate(config,request);
}

// Keep bearer credentials out of the public connection report.
export async function verifiedLegacyToken(config, request = fetch) {
  let token;
  const report = await authenticate(config,request,value=>{ token=value; });
  if (!report.verified || !token) throw Error('Memory verification failed');
  return token;
}

async function authenticate(config, request, onVerified) {
  const {clientId, companyNationalId, economicCode, privateKey, passphrase} = config;
  const report = {verified:false, server:false, authenticated:false, memory:false};
  const fail = reason => ({...report, reason});
  if (!privateKey) return fail('PRIVATE_KEY_REQUIRED');
  if (!/^[A-Z0-9]{6}$/.test(clientId) || !/^\d{11}$/.test(companyNationalId)) return fail('BAD_CONFIG');
  let key;
  try {
    key = createPrivateKey({key:privateKey,passphrase});
    if (key.asymmetricKeyType !== 'rsa') return fail('BAD_KEY');
  } catch { return fail('BAD_KEY'); }
  const network = await legacyProbe(request);
  if (network !== 'ok') return {...fail('V1_SERVER'),network};
  report.server = true;
  try {
    const auth = await query(request,'GET_TOKEN',clientId,key);
    if (typeof auth?.token !== 'string' || !/^\S+$/.test(auth.token)) return fail('V1_TOKEN');
    report.authenticated = true;
    const info = await query(request,'GET_FISCAL_INFORMATION',clientId,key,auth.token);
    if (!info?.fiscalStatus || info.nameTrade !== clientId) return fail('V1_MEMORY');
    report.memory = true;
    report.active = info.fiscalStatus === 'ACTIVE';
    const checks = [];
    if (info.nationalId) checks.push(String(info.nationalId) === companyNationalId);
    if (info.economicCode && /^\d{11,14}$/.test(economicCode)) checks.push(String(info.economicCode) === economicCode);
    report.owner = !checks.length ? 'unknown' : checks.every(Boolean) ? 'match' : 'mismatch';
    if (!report.active) return fail('MEMORY_NOT_ACTIVE');
    if (report.owner !== 'match') return fail(checks.length ? 'V1_OWNER' : 'V1_NO_OWNER');
    onVerified?.(auth.token);
    return {...report, verified:true};
  } catch (e) {
    if (e.remoteCode) report.code = e.remoteCode;
    if (e.http) report.http = e.http;
    return fail(e.name === 'TimeoutError' ? 'V1_TIMEOUT' : report.authenticated ? 'V1_MEMORY' : 'V1_TOKEN');
  }
}

export async function legacyServerInfo(request = fetch) {
  const info = await query(request, 'GET_SERVER_INFORMATION');
  if (!Number.isSafeInteger(info?.serverTime) || !Array.isArray(info.publicKeys))
    throw Error('Invalid server information');
  return info;
}
