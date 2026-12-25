import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import api, { API_BASE_URL } from '@/lib/api';

async function readFile(file) {
  if (!file?.size) return '';
  if (file.size > 16384) throw Error('حجم هر فایل باید حداکثر ۱۶ کیلوبایت باشد.');
  return file.text();
}

export default function TaxActivation({profile,version,busy,setBusy,refresh}) {
  const {companyId,memoryId,vault} = profile;
  const [source,choose] = useState(vault?.environment && !vault.revision ? 'environment' : 'file');
  const [error,setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const url = new URL(API_BASE_URL, location.href);
    const local = ['localhost','127.0.0.1'];
    if (!(local.includes(location.hostname) && local.includes(url.hostname)) &&
        !(location.protocol==='https:' && url.origin===location.origin))
      return setError('ثبت کلید فقط از طریق HTTPS هم‌دامنه یا محیط محلی مجاز است.');
    const form = event.currentTarget;
    const fields = new FormData(form);
    setError('');
    setBusy('activate');
    try {
      const body = {mode:'activate',companyId,memoryId,version,source,
        revision:vault.revision,confirmed:fields.has('confirmed')};
      if (source==='file') {
        body.key = await readFile(fields.get('key'));
        body.password = fields.get('password');
        body.cert = await readFile(fields.get('cert'));
      }
      const result = await api('/system-settings/tax/keys',{method:'POST',body,redirect:'error',cache:'no-store'});
      if (!result.activated) throw Error('فعال‌سازی تأیید نشد.');
      await refresh();
    } catch (err) { setError(err.message); }
    finally { form.reset(); setBusy(''); }
  }

  return <section className="space-y-3 rounded-lg border p-4">
    <h3 className="font-bold">کلید امضای حافظه <bdi>{memoryId}</bdi></h3>
    {vault?.revision > 0 && <div className="space-y-1">
      <p>نسخه کلید {vault.revision} · {new Date(vault.updatedAt).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'})}</p>
      <p>اثر انگشت کلید عمومی (SHA-256)</p>
      <p dir="ltr" className="break-all font-mono text-xs">{vault.fingerprint}</p>
    </div>}
    {vault?.locked ? <p role="alert">کلید ذخیره‌شده باز نشد. رمز اصلی قبلی را در سرور بازیابی کنید.</p>
      : !vault?.ready ? <p>برای فعال‌سازی، رمز اصلی MOADIAN_MASTER_KEY را یک‌بار در سرور تنظیم کنید.</p>
      : <form onSubmit={submit} autoComplete="off">
        <fieldset disabled={!!busy} className="space-y-3">
          <label>منبع کلید
            <select className="mx-2 rounded border bg-background p-2" value={source}
              onChange={e=>{choose(e.target.value); setError('');}}>
              {vault.environment && <option value="environment">کلید فعلی تنظیمات سرور</option>}
              <option value="file">فایل کلید خصوصی</option>
            </select>
          </label>
          {source==='file' && <div className="grid gap-3 md:grid-cols-2">
            <label>کلید خصوصی (private.pem)<Input type="file" name="key" required accept=".pem,.key"/></label>
            <label>رمز فایل در صورت رمزگذاری<Input type="password" dir="ltr" name="password" autoComplete="new-password" maxLength={128}/></label>
            <label>گواهی PEM {version==='v2'?'الزامی':'اختیاری'}<Input type="file" name="cert" required={version==='v2'} accept=".pem,.crt,.cer"/></label>
          </div>}
          <p>ابتدا اتصال و مالکیت با روش انتخابی بررسی می‌شود. کلید رمزگذاری‌شده بعد از ثبت قابل دانلود نیست. نسخه پشتیبان فایل و رمز آن را نگه دارید.</p>
          <label className="block" key={source}><input type="checkbox" name="confirmed" required /> {vault.revision ? 'تعویض کلید ذخیره‌شده' : 'ذخیره کلید روی سرور'} برای این حافظه را تأیید می‌کنم.</label>
          <Button type="submit">{busy==='activate' ? 'در حال بررسی و فعال‌سازی…' : vault.revision ? 'بررسی و تعویض کلید' : 'ذخیره و فعال‌سازی کلید'}</Button>
        </fieldset>
      </form>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
