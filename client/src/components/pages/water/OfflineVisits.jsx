import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ReadingForm } from './Readings';
import { fa, numbers, statuses, selectClass } from './water';
import { download, enqueue, loadRoute, replace, syncRoute, updateVisit } from './offlineRoute';

export default function OfflineVisits({ actor, filters, Identity, setDirty, dirty, estimate }) {
  const [items, setItems] = useState([]);
  const [index, setIndex] = useState(0);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const route = items.find(item => item.rows);
  const rows = route?.rows ?? [];
  const row = rows[index];
  const visit = row && items.find(item => item.id === row._id);
  const pending = items.filter(item => item.body);
  const run = useCallback(async action => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch (err) {
      setMessage(err.message);
    } finally {
      try { setItems(await loadRoute(actor)); }
      catch { setMessage('خواندن حافظه دستگاه ممکن نیست.'); }
      running.current = false;
      setBusy(false);
    }
  }, [actor]);

  useEffect(() => {
    const sync = () => run(() => navigator.onLine && syncRoute(actor));
    sync();
    window.addEventListener('online', sync);
    return () => window.removeEventListener('online', sync);
  }, [actor, run]);

  function select(i) {
    if (dirty && !window.confirm('تغییرات ثبت‌نشده کنار گذاشته شوند؟')) return;
    setDirty(false);
    setIndex(i);
  }

  function save(body) {
    run(async () => {
      await enqueue(actor, route.version, row._id, body);
      setDirty(false);
      setIndex(Math.min(index + 1, rows.length - 1));
      if (navigator.onLine) await syncRoute(actor);
    });
  }

  return <fieldset disabled={busy} className="min-w-0 space-y-4 rounded-xl border p-4">
    <p>قبل از قطع اینترنت مسیر را دریافت کنید و این صفحه را باز نگه دارید. اطلاعات روی همین مرورگر می‌ماند. پس از اتصال در این حالت، ارسال خودکار انجام می‌شود.</p>
    {message && <p role="alert" className="text-destructive">{message}</p>}
    {busy && <p role="status">در حال پردازش…</p>}
    {!route ? <Button onClick={() => run(() => download(actor, filters))}>دریافت همه نتایج جست‌وجوی فعلی</Button> : <>
      <div className="flex flex-wrap items-center gap-2">
        <span>{fa(rows.length)} انشعاب · {fa(pending.length)} در انتظار ارسال</span>
        <Button variant="outline" disabled={!pending.length} onClick={() => run(() => syncRoute(actor))}>ارسال مجدد</Button>
        <Button variant="ghost" disabled={!!pending.length || dirty} onClick={() => {
          if (window.confirm('مسیر محلی از این دستگاه پاک شود؟')) run(async () => {
            await replace(actor);
            setIndex(0);
          });
        }}>پاک کردن مسیر</Button>
      </div>
      {items.filter(i => i.warning || i.error).map(i => <p key={i.id} role="alert">
        <button className="underline" onClick={() => select(rows.findIndex(r => r._id === i.id))}>
          قرارداد {numbers(rows.find(r => r._id === i.id))}
        </button> · {i.error || i.warning}
      </p>)}
      <select className={selectClass} aria-label="مسیر ذخیره‌شده" value={index} onChange={e => select(Number(e.target.value))}>
        {rows.map((r, i) => {
          const item = items.find(v => v.id === r._id);
          return <option key={r._id} value={i}>{fa(i + 1)} · {r.owner.name} · {numbers(r)}
            {item && (item.body ? ' · در صف' : ' · ارسال شد')}</option>;
        })}
      </select>
      {row && <section key={row._id} className="space-y-3" onChange={() => setDirty(true)}>
        <Identity row={row} />
        {!visit ? <ReadingForm row={row} submit={save} estimate={estimate} /> :
          !visit.body ? <p>ارسال شد.</p> : <>
            <p>ذخیره روی دستگاه · {visit.body.readingDate} · {statuses[visit.body.status]} {visit.body.value ?? visit.body.estimatedConsumption} {visit.body.description}</p>
            {visit.error && <Button variant="outline" onClick={() => {
              if (window.confirm('پس از بررسی سوابق، این قرائت و عکس محلی حذف شود تا دوباره وارد کنید؟'))
                run(() => updateVisit(actor, visit, null));
            }}>حذف مورد ردشده از دستگاه</Button>}
          </>}
      </section>}
    </>}
  </fieldset>;
}
