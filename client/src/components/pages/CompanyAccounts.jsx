import { useState } from 'react';
import { Link } from 'wouter';
import { useStore } from '@/store/store';
import { Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import api from '@/lib/api';
import { useRequest } from './water/water';

const load = (path, signal) => api(path, { signal, cache: 'no-store' });
const fields = [['accountNumber', 'شماره حساب'], ['cardNumber', 'شماره کارت'], ['iban', 'شماره شبا']];

export default function CompanyAccounts() {
  const contractor = useStore(({ user }) => user?.roles?.includes('contractor') &&
    user.roleOptions?.some(role => role.code === 'contractor' && role.isActive));
  const { data, error, reload } = useRequest(load, '/bank-accounts/company');
  const [notice, setNotice] = useState('');
  async function copy(value, label) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice(label + ' کپی شد.');
    } catch {
      setNotice('کپی خودکار ممکن نیست. شماره را انتخاب و کپی کنید.');
    }
  }

  return <section className="min-w-0 space-y-4">
    <h2 className="text-lg font-bold">حساب‌های شرکت</h2>
    {contractor && <p className="text-sm text-muted-foreground">
      پس از واریز، تصویر فیش را در بخش <Link className="text-primary underline" href="/my-receipts">قبوض و رسیدهای من</Link> ثبت کنید.
    </p>}
    {error ? <p role="alert">{error} <Button onClick={reload}>تلاش مجدد</Button></p> : !data ?
      <p role="status">در حال دریافت حساب‌ها…</p> : !data.accounts.length &&
      <p>در حال حاضر حساب فعالی برای واریز وجود ندارد.</p>}
    <p role="status" className="text-sm">{notice}</p>
    {data?.accounts.map(account => (
      <article key={account._id} className="rounded-xl border p-4">
        <h3 className="break-words font-bold">{account.bank} · {account.title}</h3>
        <dl className="mt-2 divide-y">
          {fields.map(([key, label]) => account[key] && (
            <div key={key} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="flex min-w-0 items-center gap-2">
                <bdi dir="ltr" className="select-all break-all font-mono">{key === 'cardNumber'
                  ? account[key].match(/.{4}/g).join(' ') : account[key]}</bdi>
                <Button variant="outline" size="sm" aria-label={'کپی ' + label + ' ' + account.title}
                  onClick={() => copy(account[key], label)}><Copy size={15} />کپی</Button>
              </dd>
            </div>
          ))}
        </dl>
      </article>
    ))}
  </section>;
}
