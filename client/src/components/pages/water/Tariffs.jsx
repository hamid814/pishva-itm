import { useState } from 'react';
import { Link } from 'wouter';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useStore } from '@/store/store';
import service from '@/services/waterService';
import { WaterDate } from './WaterDate';
import { today, useRequest } from './water';

const fields = [
  ['waterRate', 'هر مترمکعب آب', 285000],
  ['monthlyFixedFee', 'آبونمان ماهانه', 2500000],
  ['vatRate', 'مالیات (درصد)', 10],
  ['excessWaterRate', 'آب غیرمجاز'],
  ['sewageRate', 'تخلیه فاضلاب'],
  ['excessSewageRate', 'تخلیه غیرمجاز فاضلاب'],
];
const fmt = n => n == null ? 'غیرفعال' : n.toLocaleString('fa-IR');

export default function Tariffs() {
  const permissions = useStore(s => s.user?.permissions ?? []);
  return permissions.includes('water.tariffs.read')
    ? <Page manage={permissions.includes('water.tariffs.manage')} />
    : <p role="alert">اجازه مشاهده تعرفه‌ها را ندارید.</p>;
}

function Page({ manage }) {
  const { data, error, reload } = useRequest(service.tariffs);
  const [creating, setCreating] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState(today);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  function reset() {
    setMessage('');
    setResult(null);
  }
  async function submit(e) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    reset();
    setBusy(true);
    try {
      if (creating) {
        await service.createTariff({ ...body, effectiveFrom: from });
        setCreating(false);
        reload();
      } else {
        setResult(await service.previewTariff({ from, to, volume: body.volume }));
      }
    } catch (err) { setMessage(err.message); }
    finally { setBusy(false); }
  }
  const current = data?.tariffs.find(t => t.effectiveFrom <= today());
  return <div className="space-y-5 text-sm">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-xl font-bold">تعرفه‌های آب</h1>
      <Link href="/water/subscriptions">بازگشت به انشعاب‌ها</Link>
    </header>
    <div className="flex items-center justify-between gap-3">
      <p>تعرفه امروز · {current?.title ?? 'تعریف نشده'} | مبالغ به ریال</p>
      {manage && <Button disabled={busy} onClick={() => { reset(); setFrom(''); setCreating(!creating); }}>
        {creating ? 'انصراف' : 'تعرفه جدید'}
      </Button>}
    </div>
    {error && <p role="alert">{error}<Button variant="link" onClick={reload}>تلاش مجدد</Button></p>}
    <form key={String(creating)} onSubmit={submit} onChange={reset} className="space-y-3 rounded-xl border bg-card p-4">
      <h2 className="font-bold">{creating ? 'ثبت نسخه جدید' : 'پیش‌نمایش هزینه یک انشعاب'}</h2>
      <p className="text-muted-foreground">{creating
        ? 'نسخه ثبت‌شده قابل ویرایش نیست. نرخ‌های غیرمجاز و فاضلاب فعلاً فقط ذخیره می‌شوند.'
        : 'روز شروع محاسبه می‌شود و روز پایان در دوره بعد قرار می‌گیرد. این محاسبه بدهی ایجاد نمی‌کند.'}</p>
      <fieldset disabled={busy} className="grid items-end gap-3 sm:grid-cols-3">
        {creating && <label>عنوان<Input name="title" required maxLength={120} /></label>}
        <WaterDate title={creating ? 'شروع اعتبار' : 'شروع دوره'} value={from} change={d => { reset(); setFrom(d); }} required />
        {creating ? <>
          <label>توضیحات<Input name="description" maxLength={1000} /></label>
          {fields.map(([name, label, initial]) => <label key={name}>{label}
            <Input dir="ltr" name={name} defaultValue={initial} required={initial != null}
              placeholder={initial == null ? 'غیرفعال' : ''} inputMode={name === 'vatRate' ? 'decimal' : 'numeric'} />
          </label>)}
        </> : <>
          <WaterDate title="پایان دوره" value={to} change={d => { reset(); setTo(d); }} required />
          <label>مصرف (مترمکعب)<Input name="volume" inputMode="numeric" dir="ltr" required /></label>
        </>}
        <Button type="submit" disabled={!from || (!creating && !to)}>{creating ? 'ثبت تعرفه' : 'محاسبه'}</Button>
      </fieldset>
      {message && <p role="alert" className="text-destructive">{message}</p>}
      {result && <div role="status" className="space-y-2">
        {result.lines.map(line => <div key={line.start} className="rounded-lg bg-muted p-3 leading-7">
          <b>{line.title} · <bdi>{line.start}</bdi> تا <bdi>{line.end}</bdi> · {fmt(line.days)} روز</b>
          <p>مصرف {fmt(line.volume)} مترمکعب با نرخ {fmt(line.waterRate)} · آب‌بها {fmt(line.usage)} · آبونمان {fmt(line.fixed)}
            {' · مالیات '}{fmt(line.vatRate)}٪ معادل {fmt(line.vat)} · جمع {fmt(line.total)}</p>
        </div>)}
        <p className="text-lg font-bold">مجموع {fmt(result.total)} ریال</p>
      </div>}
    </form>
    <h2 className="font-bold">سوابق و تعرفه‌های آینده</h2>
    {!data && !error && <p>در حال دریافت…</p>}
    {data?.tariffs.length === 0 && <p>هنوز تعرفه‌ای ثبت نشده است.</p>}
    {data?.tariffs.map(t => <article key={t._id} className="space-y-3 rounded-xl border bg-card p-4">
      <h3 className="font-bold">{t.title} · از <bdi>{t.effectiveFrom}</bdi> · {t.createdBy?.name}</h3>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-6">{fields.map(([key, label]) =>
        <div key={key}><dt className="text-muted-foreground">{label}</dt><dd>{fmt(t[key])}</dd></div>)}</dl>
      {t.description && <p className="break-words">{t.description}</p>}
    </article>)}
  </div>;
}
