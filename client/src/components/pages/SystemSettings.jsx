import TaxActivation from './TaxActivation';
import TaxKeys from './TaxKeys';
import { useState } from 'react';
import { Link } from 'wouter';
import { isSuperuser } from '@/lib/isSuperuser';
import api from '@/lib/api';
import { useStore } from '@/store/store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useRequest } from './water/water';

const load = (_, signal) => api('/system-settings', { signal, cache: 'no-store' });
const companyFields = {
  name: 'نام شرکت', nationalId: 'شناسه ملی', registrationNumber: 'شماره ثبت',
  economicCode: 'کد اقتصادی', phone: 'تلفن', postalCode: 'کد پستی', address: 'نشانی',
};
const fields = {
  alertPercent: 'درصد هشدار افزایش و کاهش مصرف (۱ تا ۱۰۰)',
  minReadings: 'حداقل قرائت برای میانگین (۲ تا ۱۰۰۰)',
  dueDays: 'مهلت پرداخت از روز صدور (۰ تا ۳۶۵۰ روز، اختیاری)',
  chequeDays: 'هشدار پیش از سررسید چک (۰ تا ۳۶۵ روز)',
};
const rules = { minDays: 'حداقل فاصله قرائت‌ها (روز)', minAmount: 'حداقل مبلغ با مالیات (ریال)' };



export default function SystemSettings() {
  const allowed = useStore(s => isSuperuser(s.user));
  return allowed ? <Editor /> : <p role="alert">دسترسی به تنظیمات سیستم مجاز نیست.</p>;
}

function Editor() {
  const initial = useRequest(load);
  const { error, reload } = initial;
  const [updated, setUpdated] = useState(null);
  const data = updated ?? initial.data;
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  if (error) return <p role="alert">{error}<Button onClick={reload}>تلاش مجدد</Button></p>;
  if (!data) return <p>در حال دریافت تنظیمات…</p>;
  async function save(e, path) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    if (path === '/system-settings') body.managerApproval = body.managerApproval === 'on';
    setBusy(true);
    setNotice('');
    try {
      await api(path, { method: 'PUT', body });
      setNotice('تغییرات ذخیره شد.');
      setUpdated(await load());
    } catch (err) { setNotice(err.message); }
    finally { setBusy(false); }
  }
  return <main dir="rtl" className="max-w-4xl space-y-4 text-sm">
    <h1 className="text-xl font-bold">تنظیمات سیستم</h1>
    {notice && <p role="status">{notice}</p>}
    <form onSubmit={e => save(e, '/system-settings/company')}>
      <fieldset disabled={busy} className="space-y-4 rounded-xl border bg-card p-4">
        <h2 className="font-bold">اطلاعات شرکت برای سربرگ چاپ قبض</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {Object.entries(companyFields).map(([key, title]) =>
            <label key={key} className={key === 'address' ? 'sm:col-span-2' : ''}>
              {title}{key === 'name' && ' (الزامی)'}
              <Input className="mt-2" name={key} required={key === 'name'}
                dir={['name', 'address'].includes(key) ? 'rtl' : 'ltr'} defaultValue={data.company?.[key] ?? ''} />
            </label>)}
        </div>
        <Button type="submit">ذخیره اطلاعات شرکت</Button>
      </fieldset>
    </form>
    <Link href="/moadian/settings" className="block rounded-xl border p-4 text-primary">تنظیمات اتصال سامانه مؤدیان ←</Link>
    {[false, true].map(smart => <form key={String(smart)} onSubmit={e => save(e, smart ? '/water/smart-bills/rules' : '/system-settings')}>
      <fieldset disabled={busy} className="space-y-4 rounded-xl border bg-card p-4">
        <h2 className="font-bold">{smart ? 'صدور هوشمند آب' : 'مصرف آب، قبوض و پرداخت'}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {Object.entries(smart ? rules : fields).map(([key, title]) => <label key={key}>{title}
            <Input className="mt-2" name={key} inputMode="numeric" required={key !== 'dueDays'}
              defaultValue={(smart ? data.rules : data.preferences)[key] ?? ''} />
          </label>)}
        </div>
        {!smart && <>
          <label className="flex items-center gap-2"><input type="checkbox" name="managerApproval"
            defaultChecked={data.preferences.managerApproval} />پرداخت ثبت‌شده توسط حسابدار نیاز به تأیید مدیر دارد</label>
          <p className="text-muted-foreground">تنظیمات چک و تأیید پرداخت با راه‌اندازی ماژول پرداخت اعمال می‌شوند.</p>
        </>}
        <Button type="submit">{smart ? 'ذخیره قواعد' : 'ذخیره تنظیمات'}</Button>
        {smart && <Link className="mr-4 underline" href="/bills/smart">صدور هوشمند آب</Link>}
      </fieldset>
    </form>)}
    <form onSubmit={e => save(e, '/system-settings/charge')}>
      <fieldset disabled={busy} className="space-y-4 rounded-xl border bg-card p-4">
        <h2 className="font-bold">تنظیمات شارژ شهرک</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label>روش پیش‌فرض<select className="mt-2 h-9 w-full rounded-lg border bg-background px-2"
            name="calculationMethod" defaultValue={data.chargeBilling.calculationMethod}>
            <option value="monthly">ماه‌شمار</option><option value="daily">روزشمار</option>
          </select></label>
          <label>مضرب گرد کردن هر ردیف (ریال)<select className="mt-2 h-9 w-full rounded-lg border bg-background px-2"
            name="roundingUnit" defaultValue={data.chargeBilling.roundingUnit}>
            {Array.from({ length: 16 }, (_, n) => <option key={n} value={10 ** n}>{(10 ** n).toLocaleString('fa-IR')}</option>)}
          </select></label>
        </div>
        <p>مهلت پرداخت از تنظیم عمومی قبوض خوانده می‌شود. تغییر این مقادیر بر قبوض قطعی اثر ندارد.</p>
        <Button type="submit">ذخیره تنظیمات شارژ</Button>
      </fieldset>
    </form>
    <details className="rounded-xl border p-4">
      <summary className="cursor-pointer">تاریخچه تغییرات (۲۰ مورد آخر)</summary>
      {!data.history.length && <p>هنوز تغییری ثبت نشده است.</p>}
      {data.history.map((item, i) => <article key={i} className="mt-3 border-t pt-3 leading-7">
        <strong>{item.by?.name ?? 'کاربر حذف‌شده'} · {new Date(item.at).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' })}</strong>
        <p>{Object.entries(item.company ?? item.rules ?? item.chargeBilling ?? item.preferences).filter(([, value]) => value !== '').map(([key, value]) =>
          ({ calculationMethod: 'روش شارژ', roundingUnit: 'مضرب گرد کردن شارژ' }[key] ?? companyFields[key] ?? rules[key] ?? fields[key] ?? 'تأیید مدیر') + ' ‌' +
          (key === 'calculationMethod' ? (value === 'daily' ? 'روزشمار' : 'ماه‌شمار') : typeof value === 'boolean' ? (value ? 'فعال' : 'غیرفعال') : value?.toLocaleString('fa-IR') ?? 'تعیین نشده')
        ).join(' · ')}</p>
      </article>)}
    </details>
  </main>;
}

const taxUrl = '/system-settings/tax';
const loadTax = (_, signal) => api(taxUrl, { signal, cache: 'no-store' });
const failures = {
  V1_SERVER:'اطلاعات سرور نسخه ۱ دریافت نشد.',
  BAD_CONFIG:'شناسه شرکت یا حافظه معتبر نیست.',
  BAD_KEY:'کلید خصوصی RSA یا رمز آن را بررسی کنید.',
  V1_TOKEN:'دریافت توکن موفق نبود. تنظیم ساعت سرور، شناسه حافظه و کلید را بررسی کنید.',
  V1_MEMORY:'توکن دریافت شد اما پاسخ استعلام حافظه قابل تأیید نبود.',
  V1_TIMEOUT:'مهلت پاسخ سرور تمام شد.',
  V1_OWNER:'اطلاعات مالک حافظه با شرکت تطابق ندارد.',
  V1_NO_OWNER:'برای تطبیق مالک، شماره اقتصادی شرکت در تنظیمات و پاسخ سامانه را بررسی کنید.',
  CERTIFICATE_REQUIRED: 'گواهی X.509 روی سرور ثبت نشده است.',
  PRIVATE_KEY_REQUIRED: 'کلید خصوصی روی سرور ثبت نشده است.',
  INVALID_CREDENTIALS_OR_MEMORY_ID: 'کلید، گواهی یا شناسه حافظه را بررسی کنید.',
  SERVER_CHECK_FAILED: 'بررسی سرور مؤدیان ناموفق بود. اعتبار گواهی و دسترسی شبکه را بررسی کنید.',
  OWNER_MISMATCH: 'شناسه ملی صاحب حافظه با شرکت یکسان نیست.',
  MEMORY_NOT_ACTIVE: 'حافظه مالیاتی فعال نیست.',
  MEMORY_CHECK_FAILED: 'استعلام حافظه ناموفق بود.',
};

const diagnostics = {
  ok:'موفق', missing:'روی سرور ثبت نشده', invalid:'قالب یا پاسخ نامعتبر',
  mismatch:'با کلید خصوصی مطابقت ندارد', unchecked:'کلید خصوصی معتبر لازم است',
  offline:'اتصال شبکه یا ارتباط امن برقرار نشد', timeout:'مهلت اتصال تمام شد',
  http:'سرور درخواست را نپذیرفت', outOfDate:'خارج از بازه اعتبار',
};

export function TaxSettings() {
  const { data, error, reload } = useRequest(loadTax);
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [selectedVersion, setVersion] = useState(null);
  const [legacy, setLegacy] = useState(null);
  const [report, setReport] = useState(null);
  const profile = saved ?? data;
  const version = selectedVersion ?? profile?.vault?.version ?? 'v2';
  async function refreshKeys() {
    setReport(null);
    setLegacy(null);
    setMessage('کلید فعال شد. در حال به‌روزرسانی وضعیت…');
    try {
      setSaved(await api(taxUrl,{cache:'no-store'}));
      setMessage('کلید با موفقیت روی سرور فعال شد.');
    } catch {
      setMessage('کلید فعال شد. برای مشاهده وضعیت جدید صفحه را تازه کنید.');
    }
  }
  const memoryId = draft ?? profile?.memoryId ?? '';
  async function run(method) {
    setReport(null);
    setLegacy(null);
    setBusy(method);
    setMessage('');
    try {
      if (method === 'preflight') {
        setReport(await api(taxUrl, { method:'POST', body:{ companyId:profile.companyId, mode:'preflight', version } }));
        return;
      }
      const result = await api(taxUrl, { method, body: { memoryId, companyId: profile.companyId, ...(method === 'POST' && {version}) } });
      if (method === 'PUT') {
        setSaved(result);
        setDraft(null);
        setMessage('شناسه حافظه ذخیره شد. اتصال هنوز بررسی نشده است.');
      } else {
        if (version === 'v1') setLegacy(result);
        setMessage(result.verified ? 'اتصال موفق بود. حافظه فعال و متعلق به شرکت است.' :
          result.code === '4011' && result.authenticated ? 'توکن دریافت شد. سامانه امضای درخواست استعلام حافظه را نپذیرفت.' :
          result.code === '4011' ? 'امضای درخواست پذیرفته نشد. شناسه حافظه و کلید عمومی ثبت‌شده برای آن را بررسی کنید.' :
          failures[result.reason] ?? 'اتصال تأیید نشد.');
      }
    } catch (e) { setMessage(e.message); }
    finally { setBusy(''); }
  }
  return <section className="space-y-3 rounded-xl border bg-card p-4 leading-7">
    <h2 className="font-bold">سامانه مؤدیان · آزمون اتصال مستقیم</h2>
    <p className="text-muted-foreground">آزمون فقط اطلاعات سرور و حافظه را می‌خواند. این آزمون صورتحسابی ارسال نمی‌کند.</p>
    {error ? <p role="alert">{error} <Button onClick={reload}>تلاش مجدد</Button></p> : !profile ?
      <p>در حال دریافت اطلاعات…</p> :
      <fieldset disabled={!!busy} className="space-y-3">
        <p>شناسه ملی شرکت <bdi>{profile.companyId}</bdi> · کلید خصوصی {profile.vault?.locked ? 'قفل شده' : profile.vault?.revision ? 'فعال از مخزن رمزگذاری‌شده' : profile.hasKey ? 'از تنظیمات محیطی' : 'ثبت نشده'}</p>
        <label className="block">روش آزمون
          <select className="mx-2 rounded-md border bg-background p-2" value={version}
            onChange={e=>{setVersion(e.target.value); setLegacy(null); setReport(null); setMessage('');}}>
            <option value="v2">نسخه ۲ · با گواهی</option>
            <option value="v1">نسخه ۱ · با کلید خصوصی و بدون گواهی</option>
          </select>
        </label>
        {version === 'v2' && <p>گواهی X.509 · {profile.certStatus} {profile.expiry &&
          ' · انقضا ' + new Date(profile.expiry).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' })}</p>}
        <label className="block max-w-xs">شناسه یکتای حافظه مالیاتی
          <Input dir="ltr" maxLength={6} value={memoryId} autoComplete="off"
            onChange={e => { setLegacy(null); setReport(null); setDraft(e.target.value.toUpperCase()); setMessage(''); }} />
        </label>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={()=>run('preflight')}>
            {busy==='preflight' ? 'در حال بررسی…' : 'بررسی شبکه و کلیدها'}
          </Button>
          <Button type="button" disabled={memoryId.length !== 6 || memoryId === profile.memoryId}
            onClick={() => run('PUT')}>{busy === 'PUT' ? 'در حال ذخیره…' : 'ذخیره شناسه'}</Button>
          <Button type="button" variant="outline" disabled={!memoryId || memoryId !== profile.memoryId}
            onClick={() => run('POST')}>{busy === 'POST' ? 'در حال استعلام…' : 'آزمون کامل اتصال'}</Button>
        </div>
      </fieldset>}
    {report && <section role="status" className="space-y-1 rounded-lg bg-muted p-3">
      <strong>بررسی اولیه · مالکیت و وضعیت حافظه هنوز بررسی نشده است</strong>
      {[['network',version==='v1'?'دریافت اطلاعات سرور نسخه ۱':'دریافت چالش از سرور مؤدیان'],['key','خواندن کلید خصوصی RSA'],
        ['pair','تطابق کلید عمومی و خصوصی'],...(version==='v1'?[]:[['certificate','تطابق گواهی و بازه اعتبار']])].map(([key,title])=>
        <p key={key}>{title} · {diagnostics[report[key]] ?? 'نامشخص'}</p>)}
      <p className="text-sm">کلید عمومی برای مقایسه اختیاری است. برای آزمون کامل، شناسه حافظه را ذخیره کنید. گواهی فقط برای نسخه ۲ لازم است.</p>
    </section>}
    {legacy && <section className="space-y-1 rounded-lg bg-muted p-3" role="status">
      <strong>نتیجه آزمون نسخه ۱</strong>
      <p>سرور · {legacy.server ? 'پاسخ معتبر' : 'تأیید نشد'}</p>
      <p>دریافت توکن · {legacy.authenticated ? 'موفق' : legacy.server ? 'ناموفق' : 'بررسی نشد'}</p>
      <p>حافظه · {legacy.memory ? legacy.active ? 'فعال' : 'غیرفعال' : 'تأیید نشد'}</p>
      <p>تطابق مالک · {legacy.owner==='match' ? 'موفق' : legacy.owner==='mismatch' ? 'مغایرت' : 'نامشخص'}</p>
      {legacy.http && <p>وضعیت HTTP · {legacy.http}</p>}
      {legacy.code && <p>کد خطای سامانه · {legacy.code}</p>}
    </section>}
    <p role="status">{message}</p>
    {profile?.memoryId && memoryId===profile.memoryId && <TaxActivation
      key={[profile.companyId,memoryId,version,profile.vault?.revision].join(':')}
      profile={profile} version={version} busy={busy} setBusy={setBusy} refresh={refreshKeys} />}
    {profile && <TaxKeys key={[profile.companyId,profile.memoryId,profile.vault?.revision].join(':')} companyId={profile.companyId} />}
  </section>;
}
