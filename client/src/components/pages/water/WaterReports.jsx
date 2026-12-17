import { useStore } from '@/store/store';
import { useState } from 'react';
import { Link } from 'wouter';
import { Button } from '@/components/ui/button';
import api from '@/lib/api';
import { selectClass, useRequest } from './water';

const load = (street, signal) => api('/water/reports' + (street ? '?street=' + street : ''), { signal, cache: 'no-store' });
const fmt = n => n.toLocaleString('fa-IR', { maximumFractionDigits: 8 });
const highlights = { branches: 'کل انشعاب‌ها', shared: 'انشعاب مشترک', unserved: 'قرارداد بدون انشعاب', valve: 'کنتور هوشمند دارای قطع‌کن' };

function Breakdown({ title, rows, total }) {
  return <section className="space-y-4 rounded-xl border bg-card p-4">
    <h2 className="font-bold">{title}</h2>
    {!rows.length && <p>انشعابی ثبت نشده است.</p>}
    {rows.map(([label, count]) => <div key={label}>
      <div className="mb-1 flex justify-between"><span>{label}</span>
        <span className="tabular-nums">{fmt(count)} {total > 0 && <span className="text-muted-foreground">
          · {fmt(Math.round(count * 1000 / total) / 10)}٪</span>}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-teal-600" style={{ width: total ? count * 100 / total + '%' : 0 }} />
      </div>
    </div>)}
  </section>;
}

export default function WaterReports() {
  const financial = useStore(s => s.user?.permissions?.includes('bills.read'));
  const [street, setStreet] = useState('');
  const { data, error, reload } = useRequest(load, street);
  const t = data?.totals;
  return <div dir="rtl" className="space-y-5 text-sm">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-xl font-bold">داشبورد آب</h1>
      <div className="flex flex-wrap items-center gap-4 print:hidden">
        <Link className="rounded-lg bg-primary px-3 py-2 text-primary-foreground" href="/water/reports/consumption">گزارش مصرف آب</Link>
        <Link className="rounded-lg border px-3 py-2" href="/water/reports/readings">عملکرد مأموران قرائت</Link>
        {financial && <Link className="rounded-lg border px-3 py-2" href="/water/reports/financial">گزارش مالی آب</Link>}
        <Link href="/water/subscriptions">مدیریت آب</Link>
        <Button variant="outline" onClick={reload}>به‌روزرسانی</Button>
        <Button disabled={!data} onClick={() => window.print()}>چاپ گزارش</Button>
      </div>
    </header>
    {error ? <p role="alert">{error} <Button variant="link" onClick={() => setStreet('')}>کل شهرک</Button></p> :
      !data ? <p>در حال دریافت گزارش…</p> : <>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-bold">وضعیت انشعاب‌ها و تجهیزات · <bdi>{data.today}</bdi></h2>
          <label className="min-w-52">محدوده گزارش
            <select className={selectClass} value={street} onChange={e => setStreet(e.target.value)}>
              <option value="">کل شهرک</option>
              {data.streets.map(s => <option key={s._id} value={s._id}>{s.name}</option>)}
            </select>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Object.entries(highlights).map(([key, title]) => <div className="rounded-xl border bg-card p-4" key={key}>
            <p className="text-muted-foreground">{title}</p>
            <strong className="mt-2 block text-2xl">{fmt(t[key])}</strong>
          </div>)}
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <Breakdown title="وضعیت آب" total={t.branches} rows={[
            ['وصل', t.connected], ['قطع', t.disconnected], ['بدون سابقه قطع و وصل', t.unknown],
          ]} />
          <Breakdown title="نوع کنتور" total={t.branches} rows={[
            ['هوشمند', t.smart], ['عادی', t.normal], ['بدون کنتور', t.missing],
          ]} />
          <Breakdown title="سایز انشعاب" total={t.branches} rows={data.sizes.map(s => [fmt(s.size) + ' اینچ', s.count])} />
          <Breakdown title="موارد نیازمند پیگیری" total={t.branches} rows={[
            ['کنتور خراب', t.damaged], ['بدون کنتور', t.missing], ['لوله‌کشی غیرمجاز', t.illegal],
          ]} />
        </div>
        <p className="leading-7 text-muted-foreground">درصدها نسبت به کل انشعاب‌های محدوده هستند. هر انشعاب مشترک یک بار شمرده می‌شود.
          وضعیت خرابی و لوله‌کشی غیرمجاز از آخرین بازدید ثبت‌شده گرفته می‌شود.
          قراردادهای بدون انشعاب بر اساس خیابان قرارداد شمارش می‌شوند.</p>
      </>}
  </div>;
}
