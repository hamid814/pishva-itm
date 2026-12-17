import { useState } from 'react';
import { Link } from 'wouter';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useStore } from '@/store/store';
import service from '@/services/waterService';
import { PreviousReading, ReadingForm } from './Readings';
import { WaterDate } from './WaterDate';
import OfflineVisits from './OfflineVisits';
import { fa, numbers, selectClass, statuses, today, useRequest } from './water';

const streetsRequest = (_, signal) => service.streets(signal);

function Identity({ row }) {
  const plates = row.contracts.map(c => c.plateNumber).filter(Boolean);
  return <div>
    <strong>{row.owner?.name} · قرارداد {numbers(row)}</strong>
    <p className="text-xs text-muted-foreground">{row.street?.name}
      {plates.length > 0 && ' · پلاک ' + plates.join('، ')}
      {row.meterSerialNumber && ' · سریال ' + row.meterSerialNumber}</p>
  </div>;
}

export default function ReadingEntry() {
  const permissions = useStore(state => state.user?.permissions ?? []);
  return permissions.includes('water.readings.create') && permissions.includes('water.subscriptions.read')
    ? <Entry estimate={permissions.includes('water.readings.estimate')} />
    : <p role="alert">اجازه ثبت قرائت ندارید.</p>;
}

function Entry({ estimate }) {
  const actor = useStore(state => state.user.id);
  const [offline, setOffline] = useState(false);
  const [paper, setPaper] = useState(false);
  const [filters, setFilters] = useState({ page: 1 });
  const [index, setIndex] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const streets = useRequest(streetsRequest);
  const { data, error, reload } = useRequest(service.list, filters);
  const rows = data?.subscriptions ?? [];
  const current = Math.min(index, rows.length - 1);
  const row = rows[current];
  const lastPage = filters.page >= data?.pagination.totalPages;

  function navigate(action) {
    if (dirty && !window.confirm('تغییرات ثبت‌نشده کنار گذاشته شوند؟')) return;
    setDirty(false);
    setNotice('');
    action();
  }
  function move(step) {
    const next = current + step;
    if (!paper && rows[next]) setIndex(next);
    else {
      setFilters({ ...filters, page: filters.page + step });
      setIndex(!paper && step < 0 ? Number.MAX_SAFE_INTEGER : 0);
    }
  }
  async function save(body) {
    setBusy(true);
    try {
      const result = await service.createReading(row._id, body);
      setNotice('قرائت قرارداد ' + numbers(row) + ' ثبت شد. ' + (result.warning || ''));
      setDirty(false);
      if (!lastPage || current < rows.length - 1) move(1);
      reload();
      window.scrollTo(0, 0);
    } catch (err) {
      setNotice(err.message);
    } finally {
      setBusy(false);
    }
  }
  return <div className={'mx-auto space-y-4 text-sm ' + (paper ? '' : 'max-w-2xl')}>
    <header className="flex items-center justify-between">
      <h1 className="text-xl font-bold">ثبت قرائت آب</h1>
      {!busy && <Link href="/water/subscriptions" onClick={e => {
        if (dirty && !window.confirm('تغییرات ثبت‌نشده کنار گذاشته شوند؟')) e.preventDefault();
      }}>انشعاب‌ها</Link>}
    </header>
    <fieldset disabled={busy} className="min-w-0 space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button variant={offline ? 'default' : 'outline'} aria-pressed={offline}
          onClick={() => navigate(() => { setOffline(!offline); if (offline) reload(); })}>
          {offline ? 'بازگشت به ثبت آنلاین' : 'مسیر آفلاین'}
        </Button>
        {!offline && <>
        {['میدانی', 'جدولی (برگه کاغذی)'].map((label, i) =>
          <Button key={label} variant={paper === !!i ? 'default' : 'outline'} aria-pressed={paper === !!i}
            onClick={() => paper !== !!i && navigate(() => { setPaper(!!i); reload(); })}>{label}</Button>)}
        </>}
      </div>
      {offline ? <OfflineVisits key={actor} actor={actor} filters={filters} Identity={Identity}
        dirty={dirty} setDirty={setDirty} estimate={estimate} /> : <>
      <form className="grid gap-2 sm:grid-cols-[1fr_2fr_auto]" onSubmit={e => {
        e.preventDefault();
        const values = Object.fromEntries(new FormData(e.currentTarget));
        navigate(() => { setIndex(0); setFilters({ ...values, search: values.search.trim(), page: 1 }); });
      }}>
        <select name="street" defaultValue={filters.street} aria-label="خیابان" className={selectClass}>
          <option value="">همه خیابان‌ها</option>
          {streets.data?.streets.map(s => <option key={s._id} value={s._id}>{s.name}</option>)}
        </select>
        <Input name="search" defaultValue={filters.search} maxLength={150} placeholder="طرف قرارداد، قرارداد، پلاک یا سریال" />
        <Button type="submit" variant="outline">جست‌وجو</Button>
      </form>
      {streets.error && <Button variant="link" onClick={streets.reload}>دریافت مجدد خیابان‌ها</Button>}
      {notice && <p role="alert" className="rounded-lg bg-amber-500/10 p-3">{notice}</p>}
      {error ? <p role="alert">{error}<Button variant="link" onClick={reload}>تلاش مجدد</Button></p>
        : !data ? <p>در حال دریافت…</p> : !row ? <p>انشعابی پیدا نشد.</p> : <>
          <div className="flex items-center justify-between gap-2">
            <Button variant="outline" disabled={filters.page === 1 && (paper || current === 0)}
              onClick={() => navigate(() => move(-1))}>قبلی</Button>
            <span>صفحه {fa(filters.page)} از {fa(data.pagination.totalPages)}
              {!paper && ' · ردیف ' + fa(current + 1) + ' از ' + fa(rows.length)}</span>
            <Button variant="outline" disabled={lastPage && (paper || current === rows.length - 1)}
              onClick={() => navigate(() => move(1))}>بعدی</Button>
          </div>
          {paper ? <Sheet rows={rows} setDirty={setDirty} setBusy={setBusy} /> :
            <section key={row._id} className="space-y-4 rounded-xl border bg-card p-4" onChange={() => setDirty(true)}>
              <Identity row={row} />
              <ReadingForm row={row} submit={save} estimate={estimate} />
            </section>}
        </>}
      </>}
    </fieldset>
  </div>;
}

function Sheet({ rows, setBusy, setDirty }) {
  const [date, setDate] = useState(today);
  const [entries, setEntries] = useState({});
  const pending = rows.filter(({ _id }) => {
    const entry = entries[_id];
    return entry && !entry.saved && (entry.value || entry.description || entry.status !== 'normal');
  });
  function update(id, patch) {
    setEntries(prev => ({ ...prev, [id]: { status: 'normal', ...prev[id], ...patch } }));
  }
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    let failed = false;
    for (const { _id } of pending) {
      const { value, status, description } = entries[_id];
      try {
        const result = await service.createReading(_id, {
          readingDate: date, status, description: description?.trim() || '',
          ...(status === 'normal' ? { value } : {}),
        });
        update(_id, { saved: date, message: result.warning });
      } catch (err) {
        failed = true;
        update(_id, { message: err.message });
      }
    }
    setDirty(failed);
    setBusy(false);
  }
  return <form onSubmit={submit} className="space-y-3">
    <div className="max-w-xs"><WaterDate title="تاریخ بازدید ردیف‌های ثبت‌نشده" value={date} change={setDate} required /></div>
    <p>فقط ردیف‌های تکمیل‌شده ثبت می‌شوند. برای رفتن به عدد بعدی Enter بزنید.</p>
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full text-right [&_td]:p-2 [&_th]:p-2">
        <thead className="bg-muted"><tr>{['انشعاب', 'عدد قبلی', 'عدد جدید', 'وضعیت', 'توضیح', 'نتیجه'].map(t => <th key={t}>{t}</th>)}</tr></thead>
        <tbody className="divide-y">{rows.map(row => {
          const id = row._id;
          const entry = entries[id] ?? { status: 'normal' };
          const change = patch => { setDirty(true); update(id, { ...patch, message: '' }); };
          return <tr key={id}>
            <td className="min-w-44"><Identity row={row} /></td>
            <td><PreviousReading row={row} date={entry.saved || date} /></td>
            <td><Input className="min-w-28" aria-label="عدد جدید" name="volume" dir="ltr" inputMode="numeric"
              pattern="[0-9۰-۹٠-٩]+" disabled={!!entry.saved || entry.status !== 'normal'}
              required={entry.status === 'normal' && !!entry.description}
              value={entry.value ?? ''} onChange={e => change({ value: e.target.value })}
              onKeyDown={e => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                const inputs = [...e.target.form.querySelectorAll('input[name="volume"]:enabled')];
                inputs[inputs.indexOf(e.target) + 1]?.focus();
              }} /></td>
            <td><select aria-label="وضعیت کنتور" className={selectClass + ' min-w-36'} disabled={!!entry.saved}
              value={entry.status} onChange={e => change({ status: e.target.value, value: '' })}>
              {Object.entries(statuses).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
            </select></td>
            <td><Input className="min-w-32" aria-label="توضیح" disabled={!!entry.saved}
              value={entry.description ?? ''} onChange={e => change({ description: e.target.value })} /></td>
            <td className="min-w-28" aria-live="polite">
              {entry.saved && <span className="text-emerald-600">ثبت شد · {entry.saved}</span>}
              {entry.message && <p role="alert" className={entry.saved ? 'text-amber-700' : 'text-destructive'}>{entry.message}</p>}
            </td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    <Button type="submit" disabled={!date || !pending.length}>ثبت {fa(pending.length)} ردیف</Button>
  </form>;
}
