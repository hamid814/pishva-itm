import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import service from '@/services/waterService';
import { fa, numbers, useRequest } from './water';
import ManualBill from './ManualBill';

function SubscriptionLabel({ row }) {
  return <span>{row.owner?.name || 'بدون نام'} · قرارداد {numbers(row)} · {row.street?.name} · ترتیب بازدید {fa(row.readingOrder)}</span>;
}

export default function WaterBillForm({ busy, setBusy }) {
  const [filters, setFilters] = useState({ page: 1 });
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  const { data, error, reload } = useRequest(service.list, filters);
  const pages = data?.pagination.totalPages;

  return selected ? (
      <fieldset disabled={busy} className="min-w-0 space-y-4 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
          <SubscriptionLabel row={selected} />
          <Button variant="outline" onClick={() => setSelected(null)}>تغییر انشعاب</Button>
        </div>
        <ManualBill id={selected._id} canIssue setBusy={setBusy} />
      </fieldset>
    ) : (
      <section className="space-y-4 rounded-xl border bg-card p-4">
        <h2 className="font-bold">انتخاب انشعاب</h2>
        <form className="flex gap-2" onSubmit={event => {
          event.preventDefault();
          setFilters({ page: 1, search: search.trim() });
        }}>
          <Input aria-label="جست‌وجوی انشعاب" placeholder="نام طرف قرارداد، شماره قرارداد، پلاک یا سریال کنتور"
            value={search} onChange={event => setSearch(event.target.value)} />
          <Button type="submit">جست‌وجو</Button>
        </form>
        {error ? <p role="alert">{error} <Button variant="link" onClick={reload}>تلاش مجدد</Button></p>
          : !data ? <p role="status">در حال دریافت انشعاب‌ها…</p>
          : !data.subscriptions.length ? <p>انشعابی پیدا نشد.</p>
          : data.subscriptions.map(row => (
            <button key={row._id} type="button" onClick={() => setSelected(row)}
              className="flex w-full items-center justify-between gap-3 rounded-lg border p-3 text-right hover:bg-muted">
              <SubscriptionLabel row={row} />
              <span className="font-medium">انتخاب</span>
            </button>
          ))}
        {pages > 1 && <footer className="flex items-center justify-between">
          <Button variant="outline" disabled={filters.page <= 1}
            onClick={() => setFilters({ ...filters, page: filters.page - 1 })}>قبلی</Button>
          <span>{fa(filters.page)} از {fa(pages)}</span>
          <Button variant="outline" disabled={filters.page >= pages}
            onClick={() => setFilters({ ...filters, page: filters.page + 1 })}>بعدی</Button>
        </footer>}
      </section>
    );
}
