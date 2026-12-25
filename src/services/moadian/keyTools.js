import { activateCredential } from './credentialStore.js';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { execFile } from 'node:child_process';
import { createPrivateKey, createPublicKey, generateKeyPair, X509Certificate } from 'node:crypto';
import { promisify } from 'node:util';
import SystemSettings from '../../models/SystemSettings.js';
import { normalizeDigits } from '../../utils/normalize.js';

async function csr(key, subject) {
  const dir = await mkdtemp(join(tmpdir(), 'nima-csr-'));
  try {
    const passphrase = randomBytes(32).toString('hex');
    const file = join(dir, 'key.pem');
    await writeFile(file, key.export({ type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase }),
      { flag: 'wx', mode: 0o600 });
    return await new Promise((resolve, reject) => {
      const child = execFile('openssl', ['req', '-new', '-batch', '-sha256', '-utf8',
        '-key', file, '-passin', 'stdin', '-subj', subject], { timeout: 10000, maxBuffer: 32768 },
      (err, out) => err ? reject(err) : resolve(out));
      child.stdin.on('error', reject);
      child.stdin.end(passphrase + '\n');
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function readKey(body) {
  if (typeof body.key !== 'string' || body.key.length > 16384 ||
      !/^-----BEGIN (RSA |ENCRYPTED )?PRIVATE KEY-----/.test(body.key.trim()) ||
      typeof body.password !== 'string') throw Error();
  const key = createPrivateKey({ key: body.key.trim(), passphrase: body.password });
  if (key.asymmetricKeyType !== 'rsa' || key.asymmetricKeyDetails.modulusLength < 2048) throw Error();
  return key;
}

export async function prepare(body, id) {
  if (!/^\d{11}$/.test(id)) throw Error();
  if (body.mode === 'check') {
    const key = readKey(body);
    if (typeof body.cert !== 'string' || body.cert.length > 16384 ||
        !body.cert.trim().startsWith('-----BEGIN CERTIFICATE-----')) throw Error();
    const cert = new X509Certificate(body.cert);
    const now = Date.now();
    return {
      matches: cert.checkPrivateKey(key),
      inDate: now >= Date.parse(cert.validFrom) && now < Date.parse(cert.validTo),
      expires: new Date(cert.validTo).toISOString(),
      subject: cert.subject, issuer: cert.issuer, fingerprint: cert.fingerprint256,
    };
  }
  if (!['generate', 'import'].includes(body.mode)) throw Error();
  const fields = [body.organization, body.unit, body.commonName];
  if (!fields.every(s => typeof s === 'string' && /^[\p{L}\p{M}\p{N} .()&,_\[\]‌-]{1,64}$/u.test(s) && s.trim())) throw Error();
  const [o, ou, cn] = fields.map(s => s.trim());
  const generate = body.mode === 'generate';
  if (generate && (typeof body.password !== 'string' || body.password.trim().length < 16 || body.password.length > 128)) throw Error();
  const key = generate ? (await promisify(generateKeyPair)('rsa', { modulusLength: 2048 })).privateKey : readKey(body);
  const request = await csr(key, '/C=IR/O=' + o + '/OU=' + ou + '/CN=' + cn + '/serialNumber=' + id);
  return {
    request, publicKey: createPublicKey(key).export({ type: 'spki', format: 'pem' }),
    ...(generate && { encryptedKey: key.export({ type: 'pkcs8', format: 'pem',
      cipher: 'aes-256-cbc', passphrase: body.password }) }),
  };
}

let busy = false;
export async function keyTools(req, res) {
  res.set('Cache-Control', 'no-store');
  const origin = req.get('origin') || '';
  const local = process.env.NODE_ENV !== 'production' && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin);
  if (!req.is('application/json') || !(local || (origin.startsWith('https://') &&
      origin === 'https://' + req.get('host') && req.get('sec-fetch-site') === 'same-origin')))
    return res.status(403).json({ message: 'از HTTPS روی دامنه خود نیما یا محیط توسعه محلی استفاده کنید.' });
  if (busy) return res.status(429).json({ message: 'کمی بعد دوباره تلاش کنید.' });
  const settings = await SystemSettings.findById('system').lean();
  const id = normalizeDigits(settings?.company?.nationalId).trim();
  if (!/^\d{11}$/.test(id) || id !== req.body?.companyId)
    return res.status(409).json({ message: 'شناسه ملی شرکت را بررسی و صفحه را تازه کنید.' });
  if (busy) return res.sendStatus(429);
  busy = true;
  try {
    if (req.body.mode === 'activate') return await activateCredential(req,res,id,settings.company);
    res.json(await prepare(req.body, id));
  } catch (e) {
    if (e.code === 'ENOENT') return res.status(503).json({ message: 'OpenSSL روی سرور در دسترس نیست.' });
    res.status(400).json({ message: 'ساخت درخواست یا بررسی گواهی انجام نشد. قالب PEM، رمز و مشخصات را بررسی کنید.' });
  } finally { busy = false; }
}
