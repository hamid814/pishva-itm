import { useState } from 'react';
import { Link } from 'wouter';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { isSuperuser } from '@/lib/isSuperuser';
import api from '@/lib/api';
import service from '@/services/waterService';
import { useStore } from '@/store/store';
import { WaterDate } from './WaterDate';
import { numbers, selectClass, useRequest } from './water';

const base = '/water/smart-bills/';
const rulesRequest = (_, signal) => api(base + 'rules', { signal, cache: 'no-store' });
const streetRequest = (_, signal) => service.streets(signal);
const fmt = n => n.toLocaleString('fa-IR');

export default function SmartBills() {
  const manager = useStore(s => isSuperuser(s.user));
  const permissions = useStore(s => s.user?.permissions ?? []);
  return permissions.includes('bills.autoCreate') && permissions.includes('bills.read')
    ? <Batch manage={manager} />
    : <p role="alert">اجازه صدور هوشمند ندارید.</p>;
}

function Batch({ manage }) {
  const [filters, setFilters] = useState({ page: 1 });
  const [customDue, setDueOn] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [results, setResults] = useState([]);
  const [selected, setSelected] = useState([]);
  const [picked, setPicked] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const rules = useRequest(rulesRequest);
  const dueOn = customDue ?? rules.data?.defaultDueOn ?? '';
  const streets = useRequest(streetRequest);
  const { data, error, reload } = useRequest(service.list, filters);
  const rows = data?.subscriptions ?? [];
  const chosen = results.filter(r => selected.includes(r.id) && r.token);
  const total = chosen.reduce((sum, r) => sum + r.total, 0);
  const issued = results.filter(r => r.number).length;

  function reset() {
    setResults([]);
    setSelected([]);
    setPicked(false);
    setConfirm(false);
    setNotice('');
  }
  function change(params) {
    reset();
    setFilters(params);
  }
  async function run(task) {
    setBusy(true);
    setNotice('');
    setConfirm(false);
    try { await task(); }
    catch (err) { setNotice(err.message); }
    finally { setBusy(false); }
  }
  function save(e) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    run(async () => {
      await api(base + 'rules', { method: 'PUT', body });
      reset();
      rules.reload();
      setNotice('قواعد صدور ذخیره شد.');
    });
  }
  function calculate(issue) {
    const items = issue ? chosen.map(({ id, token }) => ({ id, token })) : rows.map(r => ({ id: r._id }));
    run(async () => {
      const response = await api(base + (issue ? 'issue' : 'preview'), { method: 'POST', body: { items, dueOn } });
      if (issue) {
        setResults(results.map(r => response.results.find(v => v.id === r.id) ?? r));
        setSelected([]);
      } else {
        setResults(response.results);
        const eligible = response.results.filter(r => r.token && !r.warnings.length);
        setSelected(eligible.filter(r => !picked || selected.includes(r.id)).map(r => r.id));
        setPicked(true);
      }
      if (response.rules.minDays !== rules.data.minDays || response.rules.minAmount !== rules.data.minAmount) rules.reload();
    });
  }
  return <div dir="rtl" className="space-y-4 text-sm">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-xl font-bold">صدور هوشمند قبض آب</h1>
      {!busy && <Link href="/bills">مدیریت قبوض</Link>}
    </header>
    <p>برای اولین قبض دو قرائت واقعی آخر بررسی می‌شود. در دوره‌های بعد، شروع دوره پایان آخرین قبض معتبر است.</p>
    <fieldset disabled={busy} className="min-w-0 space-y-4">
      {rules.error && <p role="alert">{rules.error}<Button variant="link" onClick={rules.reload}>تلاش مجدد</Button></p>}
      {rules.data && <section className="rounded-xl border bg-card p-4">
        <p>قواعد فعال · حداقل {fmt(rules.data.minDays)} روز و {fmt(rules.data.minAmount)} ریال با مالیات</p>
        {manage && <details className="mt-2">
          <summary className="cursor-pointer">ویرایش قواعد</summary>
          <form onSubmit={save} className="mt-3 grid items-end gap-3 sm:grid-cols-3">
            <label>حداقل روز<Input name="minDays" defaultValue={rules.data.minDays} inputMode="numeric" required /></label>
            <label>حداقل مبلغ (ریال)<Input name="minAmount" defaultValue={rules.data.minAmount} inputMode="numeric" required /></label>
            <Button type="submit">ذخیره قواعد</Button>
          </form>
        </details>}
      </section>}
      <form className="grid gap-2 sm:grid-cols-[1fr_2fr_auto]" onSubmit={e => {
        e.preventDefault();
        change({ ...Object.fromEntries(new FormData(e.currentTarget)), page: 1 });
      }}>
        <select name="street" className={selectClass} aria-label="خیابان">
          <option value="">همه خیابان‌ها</option>
          {streets.data?.streets.map(s => <option key={s._id} value={s._id}>{s.name}</option>)}
        </select>
        <Input name="search" maxLength={150} placeholder="طرف قرارداد، پلاک یا شماره قرارداد" />
        <Button type="submit" variant="outline">جست‌وجو</Button>
      </form>
      {streets.error && <Button variant="link" onClick={streets.reload}>دریافت مجدد خیابان‌ها</Button>}
      <div className="flex flex-wrap items-end gap-3">
        <WaterDate title="سررسید مشترک" value={dueOn} change={d => {
          setResults([]);
          setConfirm(false);
          setNotice('');
          setDueOn(d);
        }} required />
        <Button disabled={!rows.length || !dueOn || !rules.data} onClick={() => calculate(false)}>پیش‌نمایش همین صفحه</Button>
      </div>
      {busy && <p role="status">در حال پردازش…</p>}
      {notice && <p role="status">{notice}</p>}
      {issued > 0 && <p role="status" className="text-emerald-600">{fmt(issued)} قبض صادر شد.</p>}
      {error ? <p role="alert">{error}<Button variant="link" onClick={reload}>تلاش مجدد</Button></p>
        : !data ? <p>در حال دریافت…</p> : !rows.length ? <p>انشعابی پیدا نشد.</p> : <>
          <p className="text-muted-foreground">{results.length
            ? 'موارد دارای هشدار را بعد از بررسی جداگانه انتخاب کنید. ردیف‌های غیرقابل صدور دلیل دارند.'
            : 'انشعاب‌ها را انتخاب کنید، سررسید را تعیین کنید و پیش‌نمایش بگیرید. اگر انتخابی نکنید، موارد بدون هشدار این صفحه انتخاب می‌شوند.'}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => {
              setConfirm(false);
              setPicked(true);
              setSelected(results.length ? results.filter(r => r.token && !r.warnings.length).map(r => r.id)
                : rows.map(row => row._id));
            }}>{results.length ? 'انتخاب موارد بدون هشدار' : 'انتخاب همه این صفحه'}</Button>
            <Button variant="ghost" onClick={() => { setPicked(true); setSelected([]); setConfirm(false); }}>لغو انتخاب‌ها</Button>
            <span>{fmt(selected.length)} انشعاب انتخاب شده</span>
          </div>
          <div className="divide-y rounded-xl border bg-card">
            {rows.map(row => {
              const r = results.find(item => item.id === row._id);
              return <div key={row._id} className="grid gap-2 p-3 sm:grid-cols-2">
                <label className="flex cursor-pointer items-center gap-3">
                  <input type="checkbox" className="size-5 cursor-pointer disabled:cursor-not-allowed"
                    disabled={!!r && !r.token} checked={selected.includes(row._id)} onChange={e => {
                    setPicked(true);
                    setConfirm(false);
                    setSelected(e.target.checked ? [...selected, row._id] : selected.filter(id => id !== row._id));
                  }} />
                  <span>{row.owner?.name} · قرارداد {numbers(row)}<br />{row.street?.name}</span>
                </label>
                {r && <div>
                  {r.message ? <p className="text-destructive">{r.message}</p> : <>
                    <p><bdi>{r.start}</bdi> تا <bdi>{r.end}</bdi> · {fmt(r.days)} روز · {fmt(r.volume)} مترمکعب</p>
                    <b>{fmt(r.total)} ریال</b> شامل {fmt(r.tax)} ریال مالیات
                    {r.warnings.map((w, i) => <p key={i} className="rounded bg-amber-500/15 p-2">{w}</p>)}
                    {r.number && <p>صادر شد · <bdi>{r.number}</bdi></p>}
                  </>}
                </div>}
              </div>;
            })}
          </div>
          {chosen.length > 0 && <section className="flex flex-wrap items-center gap-3 rounded-xl border p-3">
            <strong>{fmt(chosen.length)} قبض · مجموع {fmt(total)} ریال</strong>
            {!confirm ? <Button onClick={() => setConfirm(true)}>صدور انتخاب‌شده‌ها</Button> : <>
              <p>با سررسید <bdi>{dueOn}</bdi> در حساب طرف‌های قرارداد ثبت شود؟</p>
              <Button onClick={() => calculate(true)}>تأیید نهایی صدور</Button>
              <Button variant="outline" onClick={() => setConfirm(false)}>انصراف</Button>
            </>}
          </section>}
          <div className="flex items-center gap-3">
            <Button variant="outline" disabled={filters.page === 1} onClick={() => change({ ...filters, page: filters.page - 1 })}>قبلی</Button>
            {fmt(filters.page)} از {fmt(data.pagination.totalPages)}
            <Button variant="outline" disabled={filters.page >= data.pagination.totalPages} onClick={() => change({ ...filters, page: filters.page + 1 })}>بعدی</Button>
          </div>
        </>}
    </fieldset>
  </div>;
}
