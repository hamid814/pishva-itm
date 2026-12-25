import { constants, createCipheriv, createPrivateKey, createPublicKey, publicEncrypt,
  randomBytes, randomUUID, sign, verify } from 'node:crypto';
import { legacyServerInfo } from './legacyConnection.js';

// RC_TICS.IS_V01, tables 1 and async request example, pp. 10–15, 55–56.
// Input is a JSON value, with field names from the invoice/request schema.
export function normalizeV1(value) {
  const values = [];
  function visit(item) {
    if (Array.isArray(item)) return item.forEach(visit);
    if (item !== null && typeof item === 'object') {
      for (const field of Object.keys(item).sort()) visit(item[field]);
      return;
    }
    if (typeof item === 'number' && (!Number.isFinite(item) || /e/i.test(String(item))))
      throw Error('Unsupported decimal');
    if (item === undefined) throw Error('Missing value');
    values.push(item === null || item === '' ? '#' : String(item).replaceAll('#','##'));
  }
  visit(value);
  return values.join('#');
}

function checkedSignature(value, key, pub) {
  const bytes = Buffer.from(normalizeV1(value),'utf8');
  const signature = sign('RSA-SHA256',bytes,key);
  if (!verify('RSA-SHA256',bytes,pub,signature)) throw Error('Signature mismatch');
  return signature.toString('base64');
}

// No transport. The local rehearsal uses an invalid bearer token and discards the result.
export function buildLegacyRequest(invoice, keys, info, token) {
  if (!/^([A-Z0-9]{6})[0-9A-F]{15}\d$/.test(invoice?.header?.taxid) ||
      !invoice.body?.length || !Array.isArray(invoice.payments) || !token)
    throw Error('Incomplete packet');
  const key = createPrivateKey({key:keys.privateKey,passphrase:keys.passphrase});
  if (key.asymmetricKeyType !== 'rsa' || key.asymmetricKeyDetails.modulusLength < 2048)
    throw Error('Invalid signing key');
  const pub = createPublicKey(keys.publicKey || key);
  const candidates = info.publicKeys.filter(k=>k?.algorithm==='RSA' && k.purpose===1);
  if (candidates.length!==1 || typeof candidates[0].id!=='string' || !candidates[0].id.trim())
    throw Error('Ambiguous recipient');
  const recipient = createPublicKey({key:Buffer.from(candidates[0].key,'base64'),type:'spki',format:'der'});
  if (recipient.asymmetricKeyType !== 'rsa' || recipient.asymmetricKeyDetails.modulusLength < 4096)
    throw Error('Invalid recipient');
  const dataSignature = checkedSignature(invoice,key,pub);
  const secret = randomBytes(32);
  const iv = randomBytes(16);
  const payload = Buffer.from(JSON.stringify(invoice),'utf8');
  try {
    for (let i=0;i<payload.length;i++) payload[i] ^= secret[i % secret.length];
    const cipher = createCipheriv('aes-256-gcm',secret,iv);
    const data = Buffer.concat([cipher.update(payload),cipher.final(),cipher.getAuthTag()]);
    const symmetricKey = publicEncrypt({key:recipient,padding:constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash:'sha256'},Buffer.from(secret.toString('hex'),'ascii'));
    const packet = {
      uid:randomUUID(),packetType:'INVOICE.V01',retry:false,data:data.toString('base64'),
      encryptionKeyId:candidates[0].id,symmetricKey:symmetricKey.toString('base64'),
      iv:iv.toString('hex'),dataSignature,fiscalId:invoice.header.taxid.slice(0,6),
    };
    const requestTraceId = randomUUID(), timestamp = String(Date.now());
    const packets = [packet];
    const signature = checkedSignature({Authorization:token,packets,requestTraceId,timestamp},key,pub);
    return {headers:{requestTraceId,timestamp,Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:{packets,signature}};
  } finally { secret.fill(0); payload.fill(0); }
}

export async function rehearseLegacyPacket(invoice,keys,request=fetch) {
  const info = await legacyServerInfo(request);
  const {body} = buildLegacyRequest(invoice,keys,info,'LOCAL-ONLY-'+randomUUID());
  const packet = body.packets[0];
  return {type:packet.packetType,bytes:Buffer.from(packet.data,'base64').length,sent:false};
}
