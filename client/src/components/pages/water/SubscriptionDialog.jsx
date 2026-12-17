import { useState } from 'react';
import { useStore } from '@/store/store';
import { ConsumptionAverages, ReadingForm, ReadingHistory } from './Readings';
import ManualBill from './ManualBill';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import service from '@/services/waterService';
import { connections, fa, numbers, selectClass, size, statuses, types, useRequest } from './water';
import SubscriptionForm from './SubscriptionForm';
import { WaterDate } from './WaterDate';

function HistoryForm({ connection, submit }) {
  const [entries, setEntries] = useState([{ date: '', description: '' }]);
  const [status, setStatus] = useState('');
  function update(index, patch) {
    setEntries(entries.map((entry, i) => i === index ? { ...entry, ...patch } : entry));
  }
  return (
    <form className="space-y-3" onSubmit={e => {
      e.preventDefault();
      submit(connection ? { ...entries[0], status } : entries);
    }}>
      {connection && <label>وضعیت جدید<select required className={selectClass} value={status} onChange={e => setStatus(e.target.value)}>
        <option value="">انتخاب کنید</option>
        <option value="connected">وصل</option><option value="disconnected">قطع</option>
      </select></label>}
      {entries.map((entry, i) => (
        <div className="grid gap-3 rounded-xl border p-3 sm:grid-cols-2" key={i}>
          <WaterDate title={connection ? 'تاریخ تغییر وضعیت' : 'تاریخ رویداد'} value={entry.date} change={date => update(i, { date })} />
          <label className="space-y-1">{connection ? 'توضیحات (اختیاری)' : 'شرح رویداد'}
            <Input required={!connection} value={entry.description} onChange={e => update(i, { description: e.target.value })} />
          </label>
          {entries.length > 1 && <Button type="button" variant="ghost" onClick={() => setEntries(entries.filter((_, n) => n !== i))}>حذف ردیف</Button>}
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        {!connection && <Button type="button" variant="outline" onClick={() => setEntries([...entries, { date: '', description: '' }])}>افزودن رویداد دیگر</Button>}
        <Button type="submit" disabled={entries.some(entry => !entry.date)}>{connection ? 'ثبت تغییر وضعیت' : 'ثبت رویدادها'}</Button>
      </div>
    </form>
  );
}

function Details({ row }) {
  const fields = [
    ['خیابان', row.street?.name], ['ترتیب بازدید', fa(row.readingOrder)], ['سایز انشعاب', size(row.branchSize)],
    ['نوع کنتور', types[row.meterType] || 'بدون کنتور'], ['سریال', row.meterSerialNumber],
    ['تاریخ نصب', row.meterInstallationDate], ['وضعیت کنتور', statuses[row.latestMeterStatus]],
    ['وضعیت آب', connections[row.connectionStatus] || 'ثبت نشده'],
    ['آخرین عدد کنتور', fa(row.latestReading)],
    ['آخرین قرائت', row.latestReadingAt && new Date(row.latestReadingAt).toLocaleDateString('fa-IR')],
  ];
  if (row.meterType === 'smart') fields.push(['قطع‌کن', row.hasShutoffValve ? 'دارد' : 'ندارد']);
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-3 rounded-xl bg-muted/50 p-4 sm:grid-cols-3">
        {fields.map(([title, value]) => <div key={title}><dt className="text-xs text-muted-foreground">{title}</dt>
          <dd className="mt-1 break-words font-medium">{value || '—'}</dd></div>)}
      </dl>
      {row.contracts.map(c => <p key={c._id}>قرارداد {fa(c.contractNumber)} · {c.address || 'بدون آدرس'} {c.plateNumber && ' · پلاک ' + c.plateNumber}</p>)}
      <ConsumptionAverages row={row} />
      <h3 className="font-bold">تاریخچه قطع و وصل</h3>
      {!row.connectionHistory.length && <p className="text-muted-foreground">تغییر وضعیتی ثبت نشده است.</p>}
      {[...row.connectionHistory].reverse().map(c => <div className="border-s-2 ps-3" key={c._id}>
        <bdi>{c.date}</bdi> · {connections[c.status]} · {c.createdByName || '—'}<p className="break-words">{c.description}</p>
      </div>)}
      <h3 className="font-bold">رویدادها</h3>
      {!row.events.length && <p className="text-muted-foreground">رویدادی ثبت نشده است.</p>}
      {[...row.events].reverse().map(e => <p className="break-words border-s-2 ps-3" key={e._id}><bdi>{e.date}</bdi> · {e.description}</p>)}
    </div>
  );
}

const titles = { bills: 'قبض‌های آب', reading: 'ثبت قرائت', history: 'تاریخچه قرائت', view: 'جزئیات انشعاب', edit: 'ویرایش انشعاب', create: 'انشعاب جدید', events: 'ثبت رویداد', connection: 'قطع و وصل' };
const load = (id, signal) => id ? service.details(id, signal) : Promise.resolve({});

export default function SubscriptionDialog({ id, streets, can, close, saved }) {
  const [mode, setMode] = useState(id ? 'view' : 'create');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const permissions = useStore(state => state.user.permissions);
  const details = useRequest(load, id);
  const row = details.data?.subscription;
  function show(next) {
    setMode(next);
    setNotice('');
    setError('');
  }
  async function submit(body) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (mode === 'reading') {
        const result = await service.createReading(id, body);
        saved('قرائت ثبت شد.');
        show('view');
        setNotice({ warning: result.warning });
        details.reload();
        return;
      }
      if (mode === 'events') await service.events(id, body);
      else if (mode === 'connection') await service.connection(id, body);
      else await service.save(id, body);
      saved(mode === 'create' ? 'انشعاب جدید ثبت شد.' : 'تغییرات انشعاب ثبت شد.');
      if (id) { show('view'); details.reload(); }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  const description = <>{row ? row.owner?.name + ' · ' + numbers(row) : id ? 'اطلاعات انشعاب' : 'اطلاعات قرارداد، انشعاب و کنتور را وارد کنید.'}</>;
  const fields = (
    <>
        {details.error ? <p role="alert">{details.error}<Button variant="link" onClick={details.reload}>تلاش مجدد</Button></p>
          : id && !row ? <p>در حال دریافت اطلاعات…</p>
          : <fieldset disabled={busy} className="min-w-0 space-y-4">
            {mode === 'view' ? <>
              {notice && <p role={notice.warning ? 'alert' : 'status'}
                className={'rounded-lg p-3 ' + (notice.warning ? 'bg-amber-500/10 text-amber-900 dark:text-amber-200' : 'bg-muted')}>
                قرائت ثبت شد. {notice.warning}
              </p>}
              <div className="flex flex-wrap gap-2">
                {permissions.includes('water.readings.create') && <Button onClick={() => show('reading')}>ثبت قرائت</Button>}
                {permissions.includes('bills.read') && <Button variant="outline" onClick={() => show('bills')}>قبض‌های آب</Button>}
                {permissions.includes('water.readings.read') && <Button variant="outline" onClick={() => show('history')}>تاریخچه قرائت</Button>}
                {can('update') && <Button disabled={!streets} onClick={() => show('edit')}>ویرایش</Button>}
                {can('events.create') && <Button variant="outline" onClick={() => show('events')}>ثبت رویداد</Button>}
                {can('connection.update') && <Button variant="outline" onClick={() => show('connection')}>تغییر وضعیت آب</Button>}
              </div>
              <Details row={row} />
            </> : <>
              {mode === 'reading' ? <ReadingForm row={row} submit={submit} estimate={permissions.includes('water.readings.estimate')} />
                : mode === 'bills' ? <ManualBill id={id} canIssue={permissions.includes('bills.create')} setBusy={setBusy} />
                : mode === 'history' ? <ReadingHistory id={id} estimate={permissions.includes('water.readings.estimate')}
                  changed={() => { saved('سوابق قرائت به‌روز شد.'); details.reload(); }} />
                : ['edit', 'create'].includes(mode)
                ? <SubscriptionForm row={row} streets={streets} submit={submit} />
                : <HistoryForm connection={mode === 'connection'} submit={submit} />}
              {busy && <p role="status">در حال ثبت…</p>}
              {error && <p role="alert" className="text-destructive">{error}</p>}
              <Button variant="ghost" onClick={() => id ? show('view') : close()}>{mode === 'history' ? 'بازگشت' : 'انصراف'}</Button>
            </>}
          </fieldset>}
    </>
  );

  if (!id) return (
    <div dir="rtl" className="mx-auto grid max-w-2xl gap-4 rounded-xl border bg-background p-6 shadow-sm">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">انشعاب جدید</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
      </header>
      {fields}
    </div>
  );

  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) close(); }}>
      <DialogContent dir="rtl" className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{titles[mode]}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {fields}
      </DialogContent>
    </Dialog>
  );
}
