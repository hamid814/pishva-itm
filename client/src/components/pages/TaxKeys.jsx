import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import api, { API_BASE_URL } from '@/lib/api';

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/octet-stream' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export default function TaxKeys({ companyId }) {
  const [mode, setMode] = useState('check');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const generate = mode === 'generate';
  const check = mode === 'check';
  const reset = () => { setError(''); setResult(null); };
  async function submit(e) {
    e.preventDefault();
    reset();
    const form = e.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    if (generate && body.password !== body.confirm) return setError('دو رمز یکسان نیستند.');
    delete body.confirm;
    const url = new URL(API_BASE_URL, location.href);
    const local = ['localhost', '127.0.0.1'];
    if (!(local.includes(location.hostname) && local.includes(url.hostname)) &&
        !(location.protocol === 'https:' && url.origin === location.origin))
      return setError('این ابزار فقط روی HTTPS هم‌دامنه یا محیط محلی کار می‌کند.');
    setBusy(true);
    try {
      const data = await api('/system-settings/tax/keys', { method: 'POST', redirect: 'error',
        body: { ...body, companyId, mode } });
      form.reset();
      setResult(data);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <details className="border-t pt-3" onToggle={e => {
    if (!e.currentTarget.open && !busy && !result?.encryptedKey) { reset(); e.currentTarget.querySelector('form')?.reset(); }
  }}>
    <summary className="cursor-pointer font-bold">کلید و گواهی دیجیتال</summary>
    <p className="my-3 text-muted-foreground">اطلاعات برای پردازش به سرور نیما فرستاده می‌شود. فایل موقت رمزدار پس از ساخت CSR حذف می‌شود و تنظیمات فعال تغییر نمی‌کند.</p>
    <div className="flex flex-wrap gap-2">
      {Object.entries({ check: 'بررسی گواهی', import: 'درخواست با کلید قبلی', generate: 'ساخت کلید و درخواست' }).map(([value,label]) =>
        <Button type="button" key={value} disabled={busy || !!result?.encryptedKey} aria-pressed={mode === value}
          variant={mode === value ? 'default' : 'outline'} onClick={() => { reset(); setMode(value); }}>{label}</Button>)}
    </div>
    <form key={mode} autoComplete="off" onSubmit={submit} onChange={reset}>
      <fieldset disabled={busy || !!result?.encryptedKey} className="mt-4 grid gap-3">
        {!check && <>
          <p>مشخصات را مطابق دستور مرجع صدور وارد کنید. کشور ایران و شناسه ملی {companyId} در درخواست درج می‌شود.</p>
          {Object.entries({ organization: 'سازمان (O)', unit: 'واحد سازمانی (OU)', commonName: 'نام عمومی (CN)' }).map(([name,label]) =>
            <label key={name}>{label}<Input name={name} maxLength={64} required /></label>)}
        </>}
        {!generate && <label>کلید خصوصی PEM<textarea name="key" dir="ltr" spellCheck={false} required maxLength={16384}
          className="block h-24 w-full rounded-md border p-2 font-mono text-xs [-webkit-text-security:disc]" /></label>}
        {check && <label>گواهی X.509 با قالب PEM<textarea name="cert" dir="ltr" spellCheck={false} required
          className="block h-24 w-full rounded-md border p-2 font-mono text-xs" maxLength={16384} /></label>}
        <label>{generate ? 'رمز فایل کلید جدید (حداقل ۱۶ نویسه)' : 'رمز کلید در صورت رمزگذاری'}
          <Input name="password" dir="ltr" type="password" autoComplete="new-password" required={generate}
            minLength={generate ? 16 : undefined} maxLength={128} /></label>
        {generate && <label>تکرار رمز<Input name="confirm" type="password" autoComplete="new-password" required /></label>}
        <Button type="submit">{busy ? 'در حال پردازش…' : check ? 'بررسی تطابق و تاریخ' : 'ساخت درخواست CSR'}</Button>
      </fieldset>
    </form>
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {result && <div role="status" className="mt-3 space-y-2 break-words">
      {check ? <>
        <strong>{result.matches ? 'کلید مطابق است' : 'کلید مطابقت ندارد'} · {result.inDate ? 'در بازه اعتبار' : 'خارج از بازه اعتبار'}</strong>
        <p>انقضا {new Date(result.expires).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' })}</p>
        <p>دارنده <bdi>{result.subject}</bdi></p><p>صادرکننده <bdi>{result.issuer}</bdi></p>
        <p>اعتماد به صادرکننده و وضعیت ابطال بررسی نشده است.</p>
      </> : <>
        {generate && <p>پیش از پاک کردن نتیجه یا ترک صفحه کلید رمزدار را دانلود کنید. کلید و رمز قابل بازیابی نیستند.</p>}
        <div className="flex flex-wrap gap-2">
          {result.encryptedKey && <Button onClick={() => download('private.pem', result.encryptedKey)}>کلید خصوصی رمزدار</Button>}
          <Button variant="outline" onClick={() => download('public.pem', result.publicKey)}>کلید عمومی</Button>
          <Button variant="outline" onClick={() => download('request.csr', result.request)}>دانلود CSR</Button>
        </div>
      </>}
      <Button variant="outline" onClick={reset}>پاک کردن نتیجه</Button>
    </div>}
  </details>;
}
