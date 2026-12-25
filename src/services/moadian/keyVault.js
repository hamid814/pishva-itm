import { createCipheriv, createDecipheriv, createHash, createPrivateKey, createPublicKey,
  randomBytes, X509Certificate } from 'node:crypto';

export function masterReady() {
  return /^[a-fA-F0-9]{64}$/.test(process.env.MOADIAN_MASTER_KEY ?? '');
}

function master() {
  if (!masterReady()) throw Error('Vault unavailable');
  return Buffer.from(process.env.MOADIAN_MASTER_KEY, 'hex');
}

const pem = value => value?.replace(/\\n/g, '\n').trim();
export function environmentKeys() {
  return { privateKey:pem(process.env.MOADIAN_KEY_PEM), publicKey:pem(process.env.MOADIAN_PUBLIC_KEY_PEM),
    certificate:pem(process.env.MOADIAN_CERT_PEM), passphrase:process.env.MOADIAN_KEY_PASSPHRASE };
}

export function prepareKeys({privateKey, passphrase, certificate, publicKey}) {
  if (typeof privateKey !== 'string' || privateKey.length > 16384 ||
      !/^-----BEGIN (RSA |ENCRYPTED )?PRIVATE KEY-----/.test(privateKey.trim()) ||
      (passphrase != null && typeof passphrase !== 'string')) throw Error('Invalid key');
  const key = createPrivateKey({key:privateKey.trim(),passphrase});
  if (key.asymmetricKeyType !== 'rsa' || !(key.asymmetricKeyDetails.modulusLength >= 2048))
    throw Error('Invalid RSA key');
  const pub = createPublicKey(key);
  if (publicKey && !pub.equals(createPublicKey(publicKey))) throw Error('Public key mismatch');
  let cert;
  if (certificate) {
    if (typeof certificate !== 'string' || certificate.length > 16384) throw Error('Invalid certificate');
    cert = new X509Certificate(certificate);
    if (!cert.checkPrivateKey(key) || Date.now() < Date.parse(cert.validFrom) ||
        Date.now() >= Date.parse(cert.validTo)) throw Error('Invalid certificate');
  }
  return {
    privateKey:key.export({format:'pem',type:'pkcs8'}),
    publicKey:pub.export({format:'pem',type:'spki'}),
    certificate:cert?.toString(),
    fingerprint:createHash('sha256').update(pub.export({format:'der',type:'spki'})).digest('hex'),
  };
}

// Bind the ciphertext to the company, memory and revision. No user passphrase is persisted.
const context = (id,revision) => Buffer.from(JSON.stringify(['nima-tax-v1',id,revision]));
export function sealKeys(keys,id,revision) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm',master(),iv);
  cipher.setAAD(context(id,revision));
  const data = Buffer.from(JSON.stringify({privateKey:keys.privateKey,certificate:keys.certificate}));
  try {
    const encrypted = Buffer.concat([cipher.update(data),cipher.final()]);
    return Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64');
  } finally { data.fill(0); }
}

export function openKeys(record) {
  const payload = Buffer.from(record.sealed,'base64');
  const decipher = createDecipheriv('aes-256-gcm',master(),payload.subarray(0,12),{authTagLength:16});
  decipher.setAAD(context(record._id,record.revision));
  decipher.setAuthTag(payload.subarray(12,28));
  const bytes = decipher.update(payload.subarray(28));
  try {
    decipher.final();
    const keys = JSON.parse(bytes.toString());
    return {...keys, publicKey:createPublicKey(keys.privateKey).export({format:'pem',type:'spki'})};
  } finally { bytes.fill(0); }
}
