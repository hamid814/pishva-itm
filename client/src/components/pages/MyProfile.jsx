import api from '@/lib/api';
import { PasswordForm } from './auth/ChangePassword';
import { Button } from '@/components/ui/button';
import { useRequest } from './water/water';

const load = (path, signal) => api(path, { signal, cache: 'no-store' });

export default function MyProfile() {
  const { data, error, reload } = useRequest(load, '/auth/profile');
  if (error) return <p role="alert">{error} <Button onClick={reload}>تلاش مجدد</Button></p>;
  if (!data) return <p role="status">در حال دریافت اطلاعات کاربری…</p>;

  const legal = data.naturalOrLegal === 'legal';
  const fields = [
    [legal ? 'نام شخص حقوقی' : 'نام و نام خانوادگی', data.name],
    ['نوع شخصیت', legal ? 'حقوقی' : 'حقیقی'],
    [legal ? 'شناسه ملی' : 'کد ملی', data.nationalId],
    ['شماره همراه', data.phoneNumber],
    ['نقش‌های فعال', data.roles.join('، ')],
    ['نام‌های دیگر', data.otherNames],
  ];

  return <section className="space-y-5">
    <h2 className="text-lg font-bold">اطلاعات کاربری من</h2>
    <dl className="grid gap-3 sm:grid-cols-2">
      {fields.map(([label, value]) => value && (
        <div key={label} className="min-w-0 rounded-xl bg-muted/50 p-4">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="mt-2 break-words font-medium"><bdi>{value}</bdi></dd>
        </div>
      ))}
    </dl>
    {data.contacts.length > 0 && <div>
      <h3 className="mb-2 font-semibold">رابط‌ها</h3>
      <ul className="divide-y rounded-xl border px-4">
        {data.contacts.map((contact, index) => (
          <li key={index} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
            <span className="min-w-0 break-words">{[contact.name, contact.position].filter(Boolean).join(' · ')}</span>
            <bdi>{contact.phoneNumber}</bdi>
          </li>
        ))}
      </ul>
    </div>}
    <details className="rounded-xl border p-4">
      <summary className="cursor-pointer font-semibold">تغییر رمز عبور</summary>
      <div className="mt-4 max-w-md space-y-4">
        <p className="text-sm text-muted-foreground">پس از تغییر رمز، از حساب شما در دستگاه‌های دیگر خارج می‌شوید.</p>
        <PasswordForm />
      </div>
    </details>
  </section>;
}
