import { createPrivateKey, createPublicKey, sign, verify, randomBytes,
  createCipheriv, publicEncrypt, constants } from 'node:crypto';
import { legacyServerInfo } from './legacyConnection.js';

// Local capability check only. Never produce an invoice packet or expose signed bytes.
export async function localKeyCheck(invoice, keys, request = fetch) {
  const key = createPrivateKey({ key:keys.privateKey, passphrase:keys.passphrase });
  if (key.asymmetricKeyType !== 'rsa' || key.asymmetricKeyDetails.modulusLength < 2048)
    throw Error('Invalid signing key');
  const data = Buffer.from('NIMA-LOCAL-TEST\n' + JSON.stringify(invoice));
  const signature = sign('RSA-SHA256', data, key);
  if (!verify('RSA-SHA256', data, createPublicKey(keys.publicKey || key), signature))
    throw Error('Signature mismatch');
  const info = await legacyServerInfo(request);
  const candidates = info.publicKeys.filter(k=>k?.algorithm==='RSA' && k.purpose===1);
  if (candidates.length!==1 || typeof candidates[0].id!=='string' || !candidates[0].id.trim())
    throw Error('Invalid recipient');
  const recipient = createPublicKey({key:Buffer.from(candidates[0].key,'base64'),type:'spki',format:'der'});
  if (recipient.asymmetricKeyType!=='rsa' || recipient.asymmetricKeyDetails.modulusLength < 2048)
    throw Error('Invalid recipient key');
  const secret = randomBytes(32);
  try {
    const cipher = createCipheriv('aes-256-gcm',secret,randomBytes(12));
    const encrypted = Buffer.concat([cipher.update(data),cipher.update(signature),cipher.final()]);
    const wrapped = publicEncrypt({key:recipient,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},secret);
    if (!wrapped.length || encrypted.length!==data.length+signature.length || cipher.getAuthTag().length!==16)
      throw Error('Encryption failed');
    return { signed:true, encrypted:true, sent:false };
  } finally { secret.fill(0); }
}
