import { useState } from 'react';
import { Link } from 'wouter';
import api from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { WaterDate } from './WaterDate';
import { selectClass, useRequest } from './water';

const load = (params, signal) => api('/water/reports/financial?' + new URLSearchParams(params), { signal, cache: 'no-store' });
const fmt = n => n.toLocaleString('fa-IR', { maximumFractionDigits: 2 });
const modes = { debtors: 'بدهکاران', active: 'قبض‌های معتبر', overdue: 'سررسید گذشته',
  estimated: 'علی‌الحساب معتبر', cancelled: 'باطل‌شده', unbilled: 'مصرف بدون قبض' };
const labels = { issued: 'مبلغ صادرشده با مالیات', paid: 'وصولی تخصیص‌یافته', debt: 'مطالبات طرف‌های قرارداد',
  overdue: 'مانده قبوض سررسیدگذشته', fees: 'آبونمان صادرشده', feesPaid: 'آبونمان دریافتی',
  tax: 'مالیات صادرشده', taxPaid: 'مالیات دریافتی', credit: 'مانده بستانکار قبوض' };

function Details({ data }) {
  const [mode, setMode] = useState('debtors');
  const [search, setSearch] = useState('');
  const gaps = mode === 'unbilled', debtors = mode === 'debtors';
  const headers = gaps ? ['طرف قرارداد', 'قراردادها', 'اولین شروع', 'آخرین قرائت بازه', 'تعداد بازه دارای کسری'] :
    debtors ? ['طرف قرارداد', 'بدهی خالص', 'مانده قبوض سررسیدگذشته'] :
      ['طرف قرارداد', 'شماره قبض', 'نوع', 'صدور', 'سررسید', 'مبلغ آب', 'وصولی', 'مانده'];
  const rows = gaps ? data.unbilled : debtors ? data.debtors : data.invoices.filter(r =>
    mode === 'cancelled' ? r.cancelled : !r.cancelled && (mode === 'active' || r[mode]));
  const filtered = rows.filter(r => [r.name, r.number, ...(r.numbers ?? [])].join(' ').toLowerCase()
    .includes(search.trim().toLowerCase().replace(/[۰-۹٠-٩]/g, c => String(c.charCodeAt(0) & 15))));
  return <section className="space-y-3">
    <div className="grid items-center gap-3 sm:grid-cols-3">
      <select aria-label="نوع گزارش" className={selectClass} value={mode} onChange={e => { setMode(e.target.value); setSearch(''); }}>
        {Object.entries(modes).map(([v, title]) => <option key={v} value={v}>{title}</option>)}
      </select>
      <Input value={search} onChange={e => setSearch(e.target.value)} placeholder={gaps ? 'طرف قرارداد یا قرارداد' : debtors ? 'طرف قرارداد' : 'طرف قرارداد یا شماره قبض'} />
      <strong>{modes[mode]} · {fmt(filtered.length)} مورد</strong>
    </div>
    {gaps && <p>این فهرست مستقل از تاریخ صدور است. هر فاصله بین دو قرائت واقعی با مصرف مثبت که بخشی از آن قبض معتبر ندارد یک بار شمرده می‌شود.</p>}
    {mode === 'cancelled' && <p>مبلغ اولیه این قبض‌ها در جمع مالی لحاظ نشده است.</p>}
    {!filtered.length ? <p className="rounded-xl border p-6 text-center">موردی پیدا نشد.</p> :
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full whitespace-nowrap text-right [&_td]:p-3 [&_th]:p-3">
          <thead className="bg-muted"><tr>{headers.map(h => <th key={h}>{h}</th>)}</tr></thead>
          <tbody className="divide-y">{filtered.map(r => <tr key={r.id ?? r.number}>
            <td>{r.name}</td>
            {gaps ? <><td>{r.numbers.join('، ')}</td><td><bdi>{r.start}</bdi></td><td><bdi>{r.end}</bdi></td><td>{fmt(r.intervals)}</td></> :
              debtors ? <><td>{fmt(r.balance)}</td><td>{fmt(r.overdue)}</td></> :
                <><td><bdi>{r.number}</bdi></td><td>{r.estimated ? 'علی‌الحساب' : r.settlement ? 'تسویه' : 'عادی'}</td>
                  <td><bdi>{r.issuedOn}</bdi></td><td><bdi>{r.dueOn}</bdi></td><td>{fmt(r.total)}</td>
                  <td>{fmt(r.paid)}</td><td>{fmt(r.balance)}</td></>}
          </tr>)}</tbody>
        </table>
      </div>}
  </section>;
}

export default function FinancialReport() {
  const [dates, setDates] = useState({ from: '', to: '' });
  const [params, setParams] = useState({});
  const { data, error, reload } = useRequest(load, params);
  const t = data?.totals;
  return <section className="space-y-4 text-sm" dir="rtl">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-xl font-bold">گزارش مالی آب</h1>
      <Link className="print:hidden" href="/water/reports">داشبورد آب</Link>
      <Button className="print:hidden" disabled={!data} onClick={() => window.print()}>چاپ گزارش</Button>
    </header>
    <form className="grid items-end gap-3 rounded-xl border bg-card p-4 sm:grid-cols-3 print:hidden"
      onSubmit={e => { e.preventDefault(); setParams({ ...dates }); }}>
      <WaterDate title="صدور از تاریخ" value={dates.from} change={from => setDates({ ...dates, from })} />
      <WaterDate title="تا پایان روز" value={dates.to} change={to => setDates({ ...dates, to })} />
      <div className="flex gap-2"><Button type="submit">نمایش گزارش</Button>
        <Button type="button" variant="outline" onClick={() => { setDates({ from: '', to: '' }); setParams({}); }}>کل سابقه</Button>
      </div>
    </form>
    {error ? <p role="alert">{error}<Button onClick={reload}>تلاش مجدد</Button></p> : !data ?
      <p>در حال محاسبه…</p> : <>
      <p>قبض‌های صادرشده از <bdi>{data.from || 'ابتدا'}</bdi> تا <bdi>{data.to || data.today}</bdi> · مبالغ به ریال</p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {Object.entries(labels).map(([key, label]) => <div key={key} className="rounded-xl border bg-card p-3">
          <p className="text-muted-foreground">{label}</p><strong className="mt-2 block text-lg">{fmt(t[key])}</strong>
        </div>)}
        <div className="rounded-xl border bg-teal-500/10 p-3">
          درصد وصول<strong className="mt-2 block text-lg">{t.issued > 0 ? fmt(t.paid / t.issued * 100) + '٪' : '—'}</strong>
        </div>
      </div>
      <p className="leading-7 text-muted-foreground">وصولی، مجموع پرداخت‌های تخصیص‌یافته تا امروز به آب و آبونمان قبض‌های انتخابی است. سهم مالیات هر پرداخت به نسبت مبلغ ردیف محاسبه شده است. آبونمان بدون مالیات نمایش داده می‌شود. مانده سررسیدگذشته قبل از تهاتر با بستانکاری است.</p>
      <Details data={data} />
    </>}
  </section>;
}
