import { activeCredentials } from '../services/moadian/credentialStore.js';
import { checkLegacyConnection } from '../services/moadian/legacyConnection.js';
import { preflight } from '../services/moadian/preflight.js';
import { X509Certificate } from 'node:crypto';
import TaxProfile from '../models/TaxProfile.js';
import SystemSettings from '../models/SystemSettings.js';
import { normalizeDigits } from '../utils/normalize.js';
import { checkMoadianConnection } from '../services/moadian/checkConnection.js';


export async function taxProfile(req, res) {
  res.set('Cache-Control', 'no-store');
  const settings = await SystemSettings.findById('system').lean();
  const id = normalizeDigits(settings?.company?.nationalId).trim();
  if (!/^\d{11}$/.test(id)) return res.status(400).json({ message: 'ابتدا شناسه ملی ۱۱ رقمی شرکت را ذخیره کنید.' });
  let profile = await TaxProfile.findById(id).lean();
  if (req.method !== 'GET') {
    const body = req.body;
    const version = body?.version ?? 'v2';
    if (!['v1','v2'].includes(version)) return res.status(400).json({message:'نسخه اتصال معتبر نیست.'});
    const active = req.method === 'POST' ? await activeCredentials(id,profile?.memoryId) : null;
    if (active?.status.locked) return res.status(503).json({message:'کلید ذخیره‌شده باز نشد. رمز اصلی سرور را بررسی کنید.'});
    if (req.method === 'POST' && body?.mode === 'preflight' && body.companyId === id &&
        Object.keys(body).every(k=>['companyId','mode','version'].includes(k))) {
      return res.json(await preflight({
        version, ...active.keys,
      }));
    }
    if (body?.companyId !== id || typeof body.memoryId !== 'string' ||
        Object.keys(body).some(k => !['companyId','memoryId'].includes(k) && !(req.method === 'POST' && k === 'version')))
      return res.status(400).json({ message: 'اطلاعات شرکت را دوباره بارگیری کنید.' });
    const memoryId = normalizeDigits(body.memoryId).trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(memoryId))
      return res.status(400).json({ message: 'شناسه حافظه باید شش حرف یا رقم انگلیسی باشد.' });
    if (req.method === 'POST') {
      if (profile?.memoryId !== memoryId)
        return res.status(409).json({ message: 'ابتدا شناسه حافظه را ذخیره کنید.' });
      const check = version === 'v1' ? checkLegacyConnection : checkMoadianConnection;
      const result = await check({
        economicCode: normalizeDigits(settings.company.economicCode).trim(),
        clientId: memoryId, companyNationalId: id, ...active.keys,
      });
      return res.json(result);
    }
    profile = await TaxProfile.findOneAndUpdate({ _id: id },
      { $set: { memoryId, updatedBy: req.user._id } },
      { upsert: true, new: true, runValidators: true }).lean();
  }
  const active = await activeCredentials(id,profile?.memoryId);
  const {certificate, privateKey} = active.keys;
  let expiry = null;
  let certStatus = 'ثبت نشده';
  if (certificate) {
    try {
      const cert = new X509Certificate(certificate);
      expiry = new Date(cert.validTo).toISOString();
      certStatus = Date.now() < Date.parse(cert.validFrom) ? 'هنوز معتبر نیست' :
        Date.now() >= Date.parse(expiry) ? 'منقضی شده' : 'در بازه اعتبار';
    } catch { certStatus = 'قالب نامعتبر'; }
  }
  res.json({ vault:active.status, companyId: id, memoryId: profile?.memoryId ?? '', expiry, certStatus, hasKey: !!privateKey });
}
