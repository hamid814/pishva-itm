import { useState } from 'react';
import { Banknote } from 'lucide-react';
import { Link } from 'wouter';
import api, { API_BASE_URL } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { useRequest, selectClass } from './water/water';
import { Payments as PaymentDetails } from './BillPayments';
import { methods, states } from './paymentLabels';

const list = (params, signal) => api('/payments?' + new URLSearchParams(params), { signal, cache: 'no-store' });
const fmt = n => n.toLocaleString('fa-IR');
const colors = {
  approved: 'text-emerald-700 dark:text-emerald-400',
  rejected: 'text-destructive',
  cancelled: 'text-muted-foreground',
  pending: 'text-amber-700 dark:text-amber-400',
  review: 'text-amber-700 dark:text-amber-400',
};

export default function Payments() {
  const [params, setParams] = useState({ page: 1 });
  const [selected, setSelected] = useState(null);
  const { data, error, reload } = useRequest(list, params);
  const page = n => setParams({ ...params, page: n });
  return <div dir="rtl" className="space-y-4 text-sm">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="flex items-center gap-2 text-xl font-bold"><Banknote />مدیریت پرداخت‌ها</h1>
      <Link className="rounded-lg bg-primary px-4 py-2 text-primary-foreground" href="/bills">انتخاب قبض برای ثبت پرداخت</Link>
    </header>
    <form className="grid gap-2 rounded-xl border bg-card p-3 md:grid-cols-[2fr_1fr_1fr_auto_auto]"
      onSubmit={e => {
        e.preventDefault();
        setParams({ ...Object.fromEntries(new FormData(e.currentTarget)), page: 1 });
      }} onReset={() => setParams({ page: 1 })}>
      <Input name="q" maxLength={100} aria-label="جستجوی پرداخت" placeholder="طرف قرارداد، شماره قرارداد، شماره قبض یا کد پیگیری" />
      {[['status', 'همه وضعیت‌ها', states], ['method', 'همه روش‌ها', methods]].map(([key, label, options]) =>
        <select key={key} name={key} aria-label={label} className={selectClass}>
          <option value="">{label}</option>
          {Object.entries(options).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
        </select>)}
      <Button type="submit">جستجو</Button>
      <Button type="reset" variant="outline">پاک کردن</Button>
    </form>
    {error ? <p role="alert">{error} <Button onClick={reload}>تلاش مجدد</Button></p> : !data ?
      <p role="status">در حال دریافت پرداخت‌ها…</p> : <>
      <p className="text-muted-foreground">{fmt(data.total)} پرداخت · جدیدترین ثبت‌ها در ابتدا</p>
      <section className="divide-y rounded-xl border bg-card">
        {!data.payments.length && <p className="p-6 text-center">پرداختی پیدا نشد.</p>}
        {data.payments.map(p => <article key={p._id} className="grid items-center gap-3 break-words p-4 lg:grid-cols-[1fr_1fr_1fr_auto]">
          <div className="min-w-0">
            <strong>{p.contractor?.name ?? '—'}</strong>
            <p className="text-muted-foreground">قبض <bdi>{p.bill?.number ?? '—'}</bdi> · <bdi>{p.receivedOn}</bdi></p>
          </div>
          <div className="min-w-0">
            <p>{methods[p.method]}</p>
            <p className="text-muted-foreground">پیگیری <bdi>{p.tracking}</bdi></p>
          </div>
          <div>
            <strong>{fmt(p.amount)} ریال</strong>
            <p className={colors[p.status]}>{states[p.status]}</p>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-3">
            {p.submittedByContractor && <a href={API_BASE_URL + '/receipts/' + p._id + '/photo'}
              className="underline" target="_blank" rel="noreferrer">تصویر فیش</a>}
            <Button variant="outline" disabled={!p.bill} onClick={() => setSelected(p)}>جزئیات و عملیات</Button>
          </div>
        </article>)}
      </section>
      {(data.pages > 1 || params.page > 1) && <nav className="flex items-center justify-center gap-3">
        <Button variant="outline" disabled={params.page === 1} onClick={() => page(params.page - 1)}>قبلی</Button>
        صفحه {fmt(params.page)} از {fmt(data.pages)}
        <Button variant="outline" disabled={params.page >= data.pages} onClick={() => page(params.page + 1)}>بعدی</Button>
      </nav>}
    </>}
    {selected && <Dialog open onOpenChange={open => { if (!open) setSelected(null); }}>
      <DialogContent dir="rtl" className="max-h-[90vh] overflow-y-auto text-sm sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>پرداخت قبض <bdi>{selected.bill.number}</bdi></DialogTitle>
          <DialogDescription>{selected.contractor?.name} · پیگیری <bdi>{selected.tracking}</bdi></DialogDescription>
        </DialogHeader>
        <PaymentDetails bill={selected.bill} paymentId={selected._id} changed={reload} />
      </DialogContent>
    </Dialog>}
  </div>;
}
