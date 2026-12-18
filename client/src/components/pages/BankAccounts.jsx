import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import api from '@/lib/api';
import { useRequest } from './water/water';

const path = '/bank-accounts';
const list = (_, signal) => api(path, { signal, cache: 'no-store' });

export default function BankAccounts() {
  const { data, error, reload } = useRequest(list);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  function open(account) {
    setEditing(account);
    setNotice('');
  }
  async function save(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const body = { ...Object.fromEntries(form), isActive: form.has('isActive'), __v: editing.__v };
    setBusy(true);
    setNotice('');
    try {
      await api(editing._id ? path + '/' + editing._id : path, { method: editing._id ? 'PUT' : 'POST', body });
      setEditing(null);
      setNotice('حساب بانکی ذخیره شد.');
      reload();
    } catch (err) {
      setNotice(err.message);
      if (err.status === 409) reload();
    } finally { setBusy(false); }
  }
  return <section className="space-y-4 text-sm">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-bold">حساب‌های بانکی شرکت</h2>
      {!editing && <Button onClick={() => open({ isActive: true })}>افزودن حساب</Button>}
    </header>
    {notice && <p role="status">{notice}</p>}
    {editing && <form onSubmit={save}>
      <fieldset disabled={busy} className="grid gap-4 rounded-xl border p-4 sm:grid-cols-2">
        <legend className="px-2 font-bold">{editing._id ? 'ویرایش حساب' : 'حساب جدید'}</legend>
        <label>عنوان حساب<Input name="title" defaultValue={editing.title} maxLength={100} required /></label>
        <label>نام بانک<Input name="bank" defaultValue={editing.bank} maxLength={80} required /></label>
        <label>شماره حساب<Input dir="ltr" inputMode="numeric" name="accountNumber" defaultValue={editing.accountNumber} required /></label>
        <label>شماره کارت (اختیاری)<Input dir="ltr" inputMode="numeric" name="cardNumber" placeholder="0000 0000 0000 0000" defaultValue={editing.cardNumber} /></label>
        <label>شماره شبا (اختیاری)<Input dir="ltr" name="iban" placeholder="IR…" defaultValue={editing.iban} /></label>
        <label className="flex items-center gap-2"><input type="checkbox" name="isActive" defaultChecked={editing.isActive} />حساب فعال</label>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => open(null)}>انصراف</Button>
          <Button type="submit">ذخیره حساب</Button>
        </div>
      </fieldset>
    </form>}
    {error && <p role="alert">{error}<Button variant="link" onClick={reload}>تلاش مجدد</Button></p>}
    {!data && !error && <p>در حال دریافت حساب‌ها…</p>}
    {data?.accounts.length === 0 && <p className="rounded-xl border border-dashed p-6 text-center">هنوز حسابی ثبت نشده است.</p>}
    {data?.accounts.map(account => <article key={account._id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4">
      <div className="min-w-0 space-y-1 break-words">
        <h3 className="font-bold">{account.title} · {account.bank}</h3>
        <p>شماره حساب <bdi dir="ltr">{account.accountNumber}</bdi></p>
        {account.cardNumber && <p>شماره کارت <bdi dir="ltr">{account.cardNumber.match(/.{4}/g).join(' ')}</bdi></p>}
        {account.iban && <p>شبا <bdi dir="ltr">{account.iban}</bdi></p>}
      </div>
      <div className="flex items-center gap-3">
        <span className={account.isActive ? 'text-emerald-600' : 'text-muted-foreground'}>{account.isActive ? 'فعال' : 'غیرفعال'}</span>
        <Button variant="outline" disabled={!!editing} onClick={() => open(account)}>ویرایش</Button>
      </div>
    </article>)}
  </section>;
}
