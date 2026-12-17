import { useState } from 'react';
import { Link } from 'wouter';
import { Button } from '@/components/ui/button';
import { WaterDate } from './WaterDate';
import { statuses, selectClass, useRequest } from './water';
import api from '@/lib/api';

const load = (params, signal) => api('/water/reports/readings?' + new URLSearchParams(params), { signal, cache: 'no-store' });
const fmt = n => n.toLocaleString('fa-IR');
const modes = { all: 'همه انشعاب‌ها', unread: 'قرائت‌نشده', inaccessible: 'عدم دسترسی',
  missingPhoto: 'قرائت بدون تصویر', edited: 'ویرایش‌شده', estimated: 'علی‌الحساب' };
const table = 'w-full text-right whitespace-nowrap [&_td]:p-3 [&_th]:p-3';

export default function ReadingReport() {
  const [params, setParams] = useState({});
  const [dates, setDates] = useState({});
  const [street, setStreet] = useState('');
  const [mode, setMode] = useState('all');
  const { data, error, reload } = useRequest(load, params);
  const from = dates.from ?? data?.from ?? '';
  const to = dates.to ?? data?.to ?? '';
  const read = data?.streets.reduce((n, s) => n + s.read, 0);
  const rows = [];
  for (const row of data?.rows ?? []) {
    if (street && row.street !== street) continue;
    if (mode === 'unread' && row.read) continue;
    const visits = row.visits.filter(v => mode === 'all' || mode === 'unread' ||
      (mode === 'inaccessible' ? v.status === mode : v[mode]));
    if (visits.length || !row.visits.length && ['all', 'unread'].includes(mode)) rows.push({ ...row, visits });
  }
  return <section className="space-y-5 text-sm" dir="rtl">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-xl font-bold">عملکرد مأموران قرائت</h1>
      <Link className="print:hidden" href="/water/reports">داشبورد آب</Link>
      <Button className="print:hidden" disabled={!data} onClick={() => window.print()}>چاپ گزارش</Button>
    </header>
    <form className="grid items-end gap-3 rounded-xl border bg-card p-4 sm:grid-cols-3 print:hidden"
      onSubmit={e => {
        e.preventDefault();
        setDates({ from, to });
        setParams({ from, to });
      }}>
      <WaterDate title="از تاریخ" value={from} change={v => setDates({ from: v, to })} required />
      <WaterDate title="تا پایان روز" value={to} change={v => setDates({ from, to: v })} required />
      <Button type="submit" disabled={!from || !to}>نمایش گزارش</Button>
    </form>
    {error ? <p role="alert">{error}<Button variant="link" onClick={reload}>تلاش مجدد</Button></p> : !data ?
      <p>در حال محاسبه…</p> : <>
      <p>از <bdi>{data.from}</bdi> تا پایان <bdi>{data.to}</bdi> · هر انشعاب با حداقل یک قرائت عددی واقعی یک بار در پیشرفت محاسبه می‌شود.</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[['کل انشعاب‌ها', data.rows.length], ['قرائت‌شده', read], ['باقی‌مانده', data.rows.length - read],
          ['بازدید بدون دسترسی', data.agents.reduce((n, a) => n + a.inaccessible, 0)]].map(([label, count]) =>
          <div className="rounded-xl border bg-card p-4" key={label}>{label}<strong className="mt-2 block text-xl">{fmt(count)}</strong></div>)}
      </div>
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <h2 className="font-bold">پیشرفت قرائت هر خیابان</h2>
        {data.streets.map(s => {
          const percent = Math.round(s.read / s.total * 1000) / 10;
          return <div key={s.name}>
            <div className="mb-1 flex justify-between"><span>{s.name}</span><span>{fmt(s.read)} از {fmt(s.total)} · {fmt(percent)}٪</span></div>
            <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-teal-600" style={{ width: percent + '%' }} /></div>
          </div>;
        })}
      </section>
      <h2 className="font-bold">عملکرد روزانه بر اساس ثبت‌کننده و تاریخ بازدید</h2>
      {!data.agents.length ? <p>بازدید ثبت‌شده‌ای در این بازه وجود ندارد.</p> :
        <div className="overflow-x-auto rounded-xl border"><table className={table}>
          <thead className="bg-muted"><tr>{['تاریخ', 'ثبت‌کننده', 'بازدیدها', 'قرائت عددی', 'عدم دسترسی', 'علی‌الحساب'].map(h => <th key={h}>{h}</th>)}</tr></thead>
          <tbody className="divide-y">{data.agents.map(a => <tr key={a.key}>
            <td><bdi>{a.date}</bdi></td><td>{a.name}</td><td>{fmt(a.visits)}</td><td>{fmt(a.readings)}</td>
            <td>{fmt(a.inaccessible)}</td><td>{fmt(a.estimates)}</td>
          </tr>)}</tbody>
        </table></div>}
      <div className="grid items-center gap-3 sm:grid-cols-3">
        <h2 className="font-bold">جزئیات انشعاب‌ها ({fmt(rows.length)})</h2>
        <select className={selectClass} value={street} aria-label="خیابان انشعاب" onChange={e => setStreet(e.target.value)}>
          <option value="">همه خیابان‌ها</option>{data.streets.map(s => <option key={s.name}>{s.name}</option>)}
        </select>
        <select className={selectClass} value={mode} aria-label="نوع بازدید" onChange={e => setMode(e.target.value)}>
          {Object.entries(modes).map(([v, title]) => <option key={v} value={v}>{title}</option>)}
        </select>
      </div>
      {!rows.length ? <p>انشعابی با این شرایط پیدا نشد.</p> : <div className="overflow-x-auto rounded-xl border">
        <table className={table}>
          <thead className="bg-muted"><tr><th>طرف قرارداد و قرارداد</th><th>خیابان</th><th>آخرین قرائت تا امروز</th><th>بازدیدهای بازه</th></tr></thead>
          <tbody className="divide-y">{rows.map(r => <tr key={r.id}>
            <td>{r.owner}<p>{r.contracts.join('، ')}</p></td><td>{r.street}</td>
            <td>{r.last ? <><bdi>{r.last}</bdi> · {fmt(r.elapsed)} روز پیش</> : 'بدون سابقه'}</td>
            <td>{!r.visits.length && 'بدون بازدید'}{r.visits.map(v => <p key={v.id}>
              <bdi>{v.date}</bdi> · {v.name} · {v.estimated ? 'علی‌الحساب' : statuses[v.status]}
              {v.value != null && ' · ' + fmt(v.value)}{v.missingPhoto && ' · بدون تصویر'}{v.edited && ' · ویرایش‌شده'}
            </p>)}</td>
          </tr>)}</tbody>
        </table>
      </div>}
    </>}
  </section>;
}
