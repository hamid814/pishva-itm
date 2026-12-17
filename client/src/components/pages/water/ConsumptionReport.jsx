import { useState } from 'react';
import { Link } from 'wouter';
import api from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { WaterDate } from './WaterDate';
import { selectClass, useRequest } from './water';

const load = (params, signal) => api('/water/reports/consumption?' + new URLSearchParams(params), { signal, cache: 'no-store' });
const fmt = n => n == null ? '—' : n.toLocaleString('fa-IR', { maximumFractionDigits: 3 });
const digits = s => s.replace(/[۰-۹٠-٩]/g, c => String(c.charCodeAt(0) & 15));
const sum = (rows, key) => rows.reduce((total, r) => total + (r[key] ?? 0), 0);

function Chart({ rows, group }) {
  const values = new Map();
  function add(label, amount) { values.set(label, (values.get(label) ?? 0) + amount); }
  for (const r of rows) {
    if (group === 'street' || group === 'activity') add(r[group], r.volume);
    else for (const [month, volume] of Object.entries(r.months)) add(month.slice(0, group === 'year' ? 4 : 7), volume);
  }
  const max = Math.max(...values.values());
  const entries = [...values].sort(([a], [b]) => a.localeCompare(b, 'fa'));
  return <div className="space-y-2">
    {entries.map(([key, n]) => <div key={key} className="grid grid-cols-[minmax(5rem,1fr)_2fr_auto] items-center gap-3">
      <bdi>{key}</bdi>
      <div className="h-3 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-teal-600" style={{ width: n / max * 100 + '%' }} />
      </div>
      <span className="tabular-nums">{fmt(n)}</span>
    </div>)}
  </div>;
}

export default function ConsumptionReport() {
  const [params, setParams] = useState({});
  const { data, error, reload } = useRequest(load, params);
  const [from, setFrom] = useState(null);
  const [to, setTo] = useState(null);
  const [street, setStreet] = useState('');
  const [activity, setActivity] = useState('');
  const [search, setSearch] = useState('');
  const [order, setOrder] = useState('high');
  const [group, setGroup] = useState('month');
  const start = from ?? data?.from ?? '';
  const end = to ?? data?.to ?? '';
  const rows = (data?.rows ?? []).filter(r => (!street || r.street === street) && (!activity || r.activity === activity) &&
    digits([r.contractor, ...r.contracts].join(' ')).includes(digits(search.trim())));
  const covered = rows.filter(r => r.covered).sort((a, b) => (order === 'high' ? -1 : 1) * (a.volume / a.covered - b.volume / b.covered));
  const previous = rows.filter(r => r.previousDays);
  const total = sum(covered, 'volume');
  const options = key => [...new Set(data?.rows.map(r => r[key]))].sort().map(v => <option key={v}>{v}</option>);
  return <section dir="rtl" className="space-y-4 text-sm">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-xl font-bold">گزارش مصرف آب</h1>
      <Link className="print:hidden" href="/water/reports">داشبورد آب</Link>
      <Button className="print:hidden" disabled={!data} onClick={() => window.print()}>چاپ گزارش</Button>
    </header>
    <form className="grid items-end gap-3 rounded-xl border bg-card p-4 sm:grid-cols-3" onSubmit={e => {
      e.preventDefault();
      setFrom(start);
      setTo(end);
      if (params.from === start && params.to === end) reload();
      else setParams({ from: start, to: end });
    }}>
      <WaterDate title="از ابتدای روز" value={start} change={setFrom} required />
      <WaterDate title="تا ابتدای روز" value={end} change={setTo} required />
      <Button className="print:hidden" type="submit" disabled={!start || !end}>محاسبه بازه</Button>
      <select aria-label="خیابان" className={selectClass} value={street} onChange={e => setStreet(e.target.value)}>
        <option value="">همه خیابان‌ها</option>{options('street')}
      </select>
      <select aria-label="فعالیت" className={selectClass} value={activity} onChange={e => setActivity(e.target.value)}>
        <option value="">همه فعالیت‌ها</option>{options('activity')}
      </select>
      <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="نام طرف قرارداد یا شماره قرارداد" />
    </form>
    {error ? <p role="alert">{error} <Button variant="link" onClick={reload}>تلاش مجدد</Button></p> : !data ?
      <p>در حال محاسبه…</p> : <>
      <p>از <bdi>{data.from}</bdi> تا ابتدای <bdi>{data.to}</bdi> · {fmt(data.days)} روز · حجم‌ها بر حسب مترمکعب</p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ['مصرف ثبت‌شده', covered.length ? fmt(total) : '—'],
          ['میانگین روزانه در کل بازه', covered.length ? fmt(total / data.days) : '—'],
          ['مصرف دوره قبل از ' + data.previousFrom, previous.length ? fmt(sum(previous, 'previous')) : '—'],
          ['انشعاب دارای داده', fmt(covered.length) + ' از ' + fmt(rows.length)],
        ].map(([label, value]) => <div key={label} className="rounded-xl border bg-card p-4">
          <p className="text-muted-foreground">{label}</p><strong className="mt-2 block text-xl">{value}</strong>
        </div>)}
      </div>
      <p className="leading-7 text-muted-foreground">مصرف بین دو قرائت واقعی به نسبت روزها تقسیم شده است. بازه‌های مصرف صفر، علی‌الحساب و روزهای خارج از پوشش در حجم محاسبه نمی‌شوند.
        دوره قبل {fmt(previous.length)} انشعاب دارای داده دارد. اختلاف پوشش می‌تواند مقایسه را تغییر دهد.</p>
      {covered.length ? <section className="space-y-3 rounded-xl border bg-card p-4">
        <label className="block max-w-xs">نمایش مصرف به تفکیک
          <select className={selectClass} value={group} onChange={e => setGroup(e.target.value)}>
            <option value="month">ماه شمسی</option><option value="year">سال شمسی</option>
            <option value="street">خیابان</option><option value="activity">فعالیت صنعتی</option>
          </select>
        </label>
        <Chart rows={covered} group={group} />
      </section> : <p>در این محدوده داده کافی برای محاسبه مصرف وجود ندارد.</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">مصرف هر انشعاب</h2>
        <label>مرتب‌سازی بر اساس میانگین روزهای دارای داده
          <select value={order} className={selectClass} onChange={e => setOrder(e.target.value)}>
            <option value="high">پرمصرف‌ترین</option><option value="low">کم‌مصرف‌ترین</option>
          </select>
        </label>
      </div>
      <p>انشعاب مشترک یک بار با همه قراردادهایش نمایش داده می‌شود. برای مصرف به‌ازای هر مترمربع، مجموع مساحت قراردادها ملاک است.</p>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full whitespace-nowrap text-right [&_td]:p-3 [&_th]:p-3">
          <thead className="bg-muted"><tr>{['طرف قرارداد و قراردادها', 'خیابان و فعالیت', 'روزهای دارای داده', 'مصرف', 'روزانه', 'به‌ازای مترمربع', 'دوره قبل'].map(h => <th key={h}>{h}</th>)}</tr></thead>
          <tbody className="divide-y">{[...covered, ...rows.filter(r => !r.covered)].map(r => <tr key={r.id}>
            <td>{r.contractor}<p>{r.contracts.join('، ')}</p>
              {!!r.covered && <details><summary className="cursor-pointer text-teal-600">روند ماهانه</summary><Chart rows={[r]} group="month" /></details>}
            </td>
            <td>{r.street}<p>{r.activity}</p></td>
            <td>{fmt(r.covered ?? 0)}</td><td>{r.covered ? fmt(r.volume) : '—'}</td>
            <td>{r.covered ? fmt(r.volume / r.covered) : '—'}</td>
            <td>{r.covered && r.area ? fmt(r.volume / r.area) : '—'}</td>
            <td>{r.previousDays ? fmt(r.previous) : '—'}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </>}
  </section>;
}
