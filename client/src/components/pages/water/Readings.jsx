import { useMemo, useState } from 'react';
import { DateObject } from 'react-multi-date-picker';
import persian from 'react-date-object/calendars/persian';
import locale from 'react-date-object/locales/persian_fa';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import service from '@/services/waterService';
import { WaterDate } from './WaterDate';
import { MeterPhoto, StoredPhoto } from './MeterPhoto';
import { statuses, selectClass, fa, useRequest, today } from './water';

const dailyFormat = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 3 });

export function ConsumptionAverages({ row }) {
  const means = [
    ['کل سابقه', row.averageDailyConsumption],
    ['۶ ماه اخیر', row.averageDailyConsumption6M],
    ['۱۲ ماه اخیر', row.averageDailyConsumption12M],
  ];
  return (
    <section className="space-y-2 rounded-xl border p-3">
      <h3 className="font-medium">میانگین مصرف روزانه <span className="text-xs text-muted-foreground">(مترمکعب در روز)</span></h3>
      <dl className="grid grid-cols-3 gap-2 text-center">
        {means.map(([label, value]) => <div key={label} className="rounded-lg bg-muted/60 py-2">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="mt-1 font-bold">{value == null ? '—' : dailyFormat.format(value)}</dd>
        </div>)}
      </dl>
      {row.averageDailyConsumption == null && <p className="text-xs text-muted-foreground">سابقه کافی برای محاسبه میانگین وجود ندارد.</p>}
    </section>
  );
}

export function PreviousReading({ row, date }) {
  if (!row.latestReadingAt) return <span>{fa(row.latestReading)}</span>;
  const previous = new Date(row.latestReadingAt);
  const visit = new DateObject({ date, calendar: persian, locale, format: 'YYYY-MM-DD' });
  const days = visit.toJulianDay() - new DateObject(previous).toJulianDay();
  return <span>{fa(row.latestReading)} · {previous.toLocaleDateString('fa-IR')}
    {date && days >= 0 && ' · فاصله ' + fa(days) + ' روز'}</span>;
}

export function ReadingForm({ row, submit, estimate, initial }) {
  const [date, setDate] = useState(initial?.readingDate ?? today);
  const [status, setStatus] = useState(initial?.value != null ? 'normal' : initial?.status ?? 'normal');
  const [estimated, setEstimated] = useState(!!initial?.isEstimated);
  const [photo, setPhoto] = useState(null);
  function save(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const body = { readingDate: date, status, description: form.get('description').trim() };
    if (status === 'normal') body.value = form.get('volume');
    if (estimated) {
      body.isEstimated = true;
      body.estimatedConsumption = form.get('volume');
    }
    if (photo && !photo.confirmed) return;
    submit(initial ? body : { ...body, photo });
  }
  return (
    <form className="space-y-4" onSubmit={save}>
      {!initial && <><div className="rounded-lg bg-muted p-3">
        آخرین عدد واقعی <PreviousReading row={row} date={date} />
      </div>
      <ConsumptionAverages row={row} /></>}
      <div className="grid gap-3 sm:grid-cols-2">
        <WaterDate title="تاریخ بازدید" value={date} change={setDate} required />
        <label>وضعیت کنتور
          <select className={selectClass} value={status} onChange={e => { setStatus(e.target.value); setEstimated(false); }}>
            {Object.entries(statuses).map(([code, text]) => <option key={code} value={code}>{text}</option>)}
          </select>
        </label>
      </div>
      {estimate && status === 'damaged' && <label className="flex items-center gap-2">
        <input type="checkbox" checked={estimated} onChange={e => setEstimated(e.target.checked)} />
        ثبت مصرف علی‌الحساب بابت خرابی یا تعویض
      </label>}
      {(status === 'normal' || estimated) && <label key={status} className="block">
        {estimated ? 'مصرف علی‌الحساب (مترمکعب)' : 'عدد فعلی کنتور'}
        <Input name="volume" defaultValue={estimated ? initial?.estimatedConsumption : initial?.value}
          dir="ltr" inputMode="numeric" required pattern="[0-9۰-۹٠-٩]+" />
      </label>}
      <label className="block">{estimated ? 'توضیح خرابی یا تعویض (الزامی)' : 'توضیحات'}
        <Input name="description" defaultValue={initial?.description} required={estimated} />
      </label>
      {!initial && <MeterPhoto photo={photo} change={setPhoto} />}
      <Button type="submit" disabled={!date || (!!photo && !photo.confirmed)}>{initial ? 'ذخیره اصلاحات' : 'ثبت قرائت'}</Button>
    </form>
  );
}

function summary(r) {
  if (r.cancelled) return 'باطل شده';
  return [r.readingDate, statuses[r.status], r.isEstimated ? 'علی‌الحساب ' + fa(r.estimatedConsumption)
    : fa(r.value), r.assessment && 'مصرف ' + fa(r.assessment.consumption) + ' در ' + fa(r.assessment.days) + ' روز',
    r.description].filter(Boolean).join(' · ');
}

function Revision({ id, reading, estimate, changed }) {
  const [action, setAction] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(body) {
    setBusy(true);
    try {
      await service.revise(id, reading._id, { ...body, version: reading.__v, action });
      changed();
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  }
  return <fieldset disabled={busy} className="min-w-0 space-y-2">
    {reading.changes?.length > 0 && <details className="text-xs">
      <summary className="cursor-pointer">سابقه تغییرات ({fa(reading.changes.length)})</summary>
      {reading.changes.map((c, i) => <div key={i} className="space-y-1 border-b py-2 break-words">
        <b>{{ edit: 'ویرایش', cancel: 'ابطال', recalculate: 'محاسبه مجدد مصرف' }[c.action]} · {c.actor?.name} · {new Date(c.at).toLocaleString('fa-IR')}</b>
        <p>قبل · {summary(c.before)}</p>
        <p>بعد · {summary(c.after)}</p>
        {c.reason && <p>دلیل ابطال · {c.reason}</p>}
      </div>)}
    </details>}
    {!action && reading.canEdit && <Button variant="outline" size="sm" onClick={() => setAction('edit')}>ویرایش</Button>}
    {!action && reading.canCancel && <Button variant="ghost" size="sm" onClick={() => setAction('cancel')}>ابطال</Button>}
    {action === 'edit' && <ReadingForm initial={reading} estimate={estimate} submit={submit} />}
    {action === 'cancel' && <form className="space-y-2" onSubmit={e => {
      e.preventDefault();
      submit({ reason: new FormData(e.currentTarget).get('reason') });
    }}>
      <label>دلیل ابطال<Input name="reason" required maxLength={1000} /></label>
      <Button type="submit" variant="destructive">تأیید ابطال</Button>
    </form>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {action && <Button variant="ghost" onClick={() => { setAction(''); setError(''); }}>انصراف</Button>}
  </fieldset>;
}

export function ReadingHistory({ id, estimate, changed }) {
  const [page, setPage] = useState(1);
  const params = useMemo(() => ({ id, page }), [id, page]);
  const { data, error, reload } = useRequest(service.readings, params);
  if (error) return <p role="alert">{error}<Button variant="link" onClick={reload}>تلاش مجدد</Button></p>;
  if (!data) return <p>در حال دریافت…</p>;
  if (!data.readings.length) return <p>هنوز بازدیدی ثبت نشده است.</p>;
  return <>
    <ul className="divide-y">
      {data.readings.map(r => <li key={r._id} className="space-y-1 py-3">
        <div className="flex flex-wrap justify-between gap-2">
          <bdi>{r.readingDate}</bdi><span>{statuses[r.status]}</span>
          <strong>{r.cancelled ? 'باطل شده · ' + r.changes.at(-1).reason : r.isEstimated ? 'علی‌الحساب · ' + fa(r.estimatedConsumption) + ' مترمکعب' :
            r.value == null ? 'بدون عدد' : 'عدد کنتور ' + fa(r.value)}</strong>
        </div>
        {r.assessment && <p className="text-xs">
          مصرف · {fa(r.assessment.consumption)} مترمکعب در {fa(r.assessment.days)} روز
          {' · روزانه '}{dailyFormat.format(r.assessment.daily)} مترمکعب
        </p>}
        {r.warning && <p className="rounded-lg bg-amber-500/10 p-2 text-amber-900 dark:text-amber-200">{r.warning}</p>}
        <StoredPhoto id={id} reading={r} />
        <Revision id={id} reading={r} estimate={estimate} changed={changed} />
        <p className="break-words text-xs text-muted-foreground">{r.createdBy?.name} {r.description && ' · ' + r.description}</p>
      </li>)}
    </ul>
    {data.pagination.totalPages > 1 && <div className="flex items-center gap-3">
      <Button variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>قبلی</Button>
      {fa(page)} از {fa(data.pagination.totalPages)}
      <Button variant="outline" disabled={page >= data.pagination.totalPages} onClick={() => setPage(page + 1)}>بعدی</Button>
    </div>}
  </>;
}
