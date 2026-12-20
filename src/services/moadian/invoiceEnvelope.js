import {
  constants, createCipheriv, createPrivateKey, createPublicKey, publicEncrypt,
  randomBytes, sign, X509Certificate,
} from 'node:crypto';

// RC_TICS.IS v1.5, sections 7-1-2 and 7-1-3. Server-side only.
// Credentials and server information must never be supplied by an HTTP client.
const encode = value => Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');

function recipient(info) {
  const keys = info?.publicKeys?.filter(k => k?.purpose === 1 && k.algorithm === 'RSA');
  if (keys?.length !== 1 || typeof keys[0].id !== 'string' || !keys[0].id.trim())
    throw Error('Expected one identified encryption key');
  const { key, id } = keys[0];
  const publicKey = createPublicKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'spki' });
  if (publicKey.asymmetricKeyType !== 'rsa' || publicKey.asymmetricKeyDetails.modulusLength < 2048)
    throw Error('Invalid encryption key');
  return { publicKey, id };
}

export function sealInvoice(invoice, { certificate, privateKey, passphrase }, serverInfo) {
  if (!invoice?.header?.taxid || !invoice.body?.length || !Array.isArray(invoice.payments))
    throw Error('Incomplete invoice');
  const cert = new X509Certificate(certificate);
  const key = createPrivateKey({ key: privateKey, passphrase });
  const now = new Date();
  if (!(now >= Date.parse(cert.validFrom) && now < Date.parse(cert.validTo)) ||
      key.asymmetricKeyType !== 'rsa' || key.asymmetricKeyDetails.modulusLength < 2048 ||
      !cert.checkPrivateKey(key)) throw Error('Invalid signing credentials');
  const { publicKey, id } = recipient(serverInfo);
  const protectedHeader = encode({
    alg: 'RS256', x5c: [cert.raw.toString('base64')],
    sigT: now.toISOString().slice(0, 19) + 'Z', crit: ['sigT'],
  });
  const input = protectedHeader + '.' + encode(invoice);
  const signature = sign('sha256', Buffer.from(input, 'ascii'),
    { key, padding: constants.RSA_PKCS1_PADDING });
  const signed = input + '.' + signature.toString('base64url');

  const header = encode({ alg: 'RSA-OAEP-256', enc: 'A256GCM', kid: id });
  const iv = randomBytes(12);
  const secret = randomBytes(32);
  try {
    const wrapped = publicEncrypt({ key: publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: 'sha256' }, secret);
    const cipher = createCipheriv('aes-256-gcm', secret, iv, { authTagLength: 16 });
    cipher.setAAD(Buffer.from(header, 'ascii'));
    const encrypted = Buffer.concat([cipher.update(signed, 'ascii'), cipher.final()]);
    return [header, ...[wrapped, iv, encrypted, cipher.getAuthTag()].map(b => b.toString('base64url'))].join('.');
  } finally {
    secret.fill(0);
  }
}
