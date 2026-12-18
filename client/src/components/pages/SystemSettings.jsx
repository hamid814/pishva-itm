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
    <details className="rounded-xl border p-4">
      <summary className="cursor-pointer">تاریخچه تغییرات (۲۰ مورد آخر)</summary>
      {!data.history.length && <p>هنوز تغییری ثبت نشده است.</p>}
      {data.history.map((item, i) => <article key={i} className="mt-3 border-t pt-3 leading-7">
        <strong>{item.by?.name ?? 'کاربر حذف‌شده'} · {new Date(item.at).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' })}</strong>
        <p>{Object.entries(item.company ?? item.rules ?? item.preferences).filter(([, value]) => value !== '').map(([key, value]) =>
          (companyFields[key] ?? rules[key] ?? fields[key] ?? 'تأیید مدیر') + ' ‌' +
          (typeof value === 'boolean' ? (value ? 'فعال' : 'غیرفعال') : value?.toLocaleString('fa-IR') ?? 'تعیین نشده')
        ).join(' · ')}</p>
      </article>)}
    </details>
  </main>;
}
