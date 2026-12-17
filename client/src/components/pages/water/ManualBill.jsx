import { useState } from 'react';
import { Button } from '@/components/ui/button';
import service from '@/services/waterService';
import { WaterDate } from './WaterDate';
import { selectClass, useRequest } from './water';

const fmt = value => value.toLocaleString('fa-IR');
const statuses = { issued: 'صادرشده', paid: 'تسویه', partial: 'پرداخت ناقص', cancelled: 'باطل شده' };

export default function ManualBill({ id, canIssue, setBusy }) {
  const { data, error, reload } = useRequest(service.billingOptions, id);
  const [form, setValues] = useState({ fromReading: '', toReading: '', dueOn: null });
  const values = { ...form, dueOn: form.dueOn ?? data?.defaultDueOn ?? '' };
  const [preview, setPreview] = useState(null);
  const [message, setMessage] = useState('');
  function change(key, value) {
    setValues(prev => ({ ...prev, [key]: value }));
    setPreview(null);
    setMessage('');
  }
  async function submit(issue) {
    setBusy(true);
    setMessage('');
    try {
      if (issue) {
        const bill = await service.issueBill(id, { ...values, token: preview.token });
        setPreview(bill);
        setValues({ fromReading: '', toReading: '', dueOn: null });
        reload();
      } else setPreview(await service.previewBill(id, values));
    } catch (err) {
      setMessage(err.message);
      setPreview(null);
      if (err.status === 409) reload();
    } finally { setBusy(false); }
  }
  function picker(key, label) {
    return <label>{label}
      <select className={selectClass} value={values[key]} onChange={e => change(key, e.target.value)}>
        <option value="">انتخاب قرائت</option>
        {data.readings.map(r => <option key={r.id} value={r.id}>{r.date} · عدد {fmt(r.value)}</option>)}
        {key === 'toReading' && data.estimates.map(r =>
          <option key={r.id} value={r.id}>{r.date} · علی‌الحساب {fmt(r.volume)} مترمکعب</option>)}
      </select>
    </label>;
  }
  return <div className="space-y-4">
    {error && <p role="alert">{error}<Button variant="link" onClick={reload}>تلاش مجدد</Button></p>}
    {!data && !error && <p>در حال دریافت…</p>}
    {data && canIssue && (!data.readings.length || data.readings.length + data.estimates.length < 2 ? <p>صدور دستی به قرائت شروع و قرائت واقعی یا علی‌الحساب پایان نیاز دارد.</p> : <>
      <div className="grid gap-3 sm:grid-cols-2">
        {picker('fromReading', 'قرائت شروع')}
        {picker('toReading', 'قرائت پایان')}
        <WaterDate title="مهلت پرداخت" value={values.dueOn} change={d => change('dueOn', d)} required />
        <Button className="self-end" variant="outline" disabled={!Object.values(values).every(Boolean)}
          onClick={() => submit(false)}>پیش‌نمایش قبض</Button>
      </div>
    </>)}
    {canIssue && data?.bills.some(b => b.isEstimated && b.status !== 'cancelled' && !b.settledBy) &&
      <p>برای تسویه، قرائت واقعی شروع قبض علی‌الحساب و قرائت واقعی پایان دوره را انتخاب کنید.</p>}
    {message && <p role="alert" className="text-destructive">{message}</p>}
    {preview && <section className="space-y-3 rounded-xl border p-3">
      {preview.number ? <p role="status" className="font-bold text-emerald-600">قبض <bdi>{preview.number}</bdi> صادر شد.</p>
        : <h3 className="font-bold">پیش‌نمایش · مبالغ به ریال</h3>}
      <p>مصرف {preview.isEstimated && 'علی‌الحساب '}{fmt(preview.volume)} مترمکعب · سررسید <bdi>{preview.dueOn}</bdi></p>
      {preview.settlement && <div className="rounded-lg bg-muted p-3">
        <p>تسویه قبض <bdi>{preview.settlement.number}</bdi> · علی‌الحساب {fmt(preview.settlement.volume)} مترمکعب</p>
        <p>اختلاف مصرف {fmt(preview.volume - preview.settlement.volume)} مترمکعب</p>
        <p>هزینه واقعی با مالیات {fmt(preview.total + preview.settlement.amount)} · کسر علی‌الحساب {fmt(preview.settlement.amount)} ریال</p>
      </div>}
      {preview.warnings.map((w, i) => <p role="alert" key={i} className="rounded-lg bg-amber-500/15 p-2">{w}</p>)}
      {preview.lines.map(l => <div key={l.start + l.title} className="border-b pb-2 leading-7">
        <b>{l.title} · {l.tariff}</b> · <bdi>{l.start}</bdi> تا <bdi>{l.end}</bdi> ({fmt(l.days)} روز)
        <p>{fmt(l.quantity)} {l.unit} · نرخ {fmt(l.rate)} · مبلغ {fmt(l.amount)} · مالیات {fmt(l.tax)}</p>
      </div>)}
      <p>قبل از مالیات {fmt(preview.subtotal)} · مالیات {fmt(preview.tax)}</p>
      <p className="text-muted-foreground">مانده قبلی آب طرف قرارداد (جدا از قبض جاری) · {fmt(preview.previousBalance)}</p>
      <strong className="block">{preview.total < 0 ? 'بستانکاری این تسویه' : 'مبلغ این قبض'} {fmt(Math.abs(preview.total))} ریال</strong>
      {!preview.number && <Button onClick={() => submit(true)}>تأیید و صدور نهایی قبض</Button>}
    </section>}
    <h3 className="font-bold">قبض‌های قبلی انشعاب</h3>
    {data?.bills.length === 0 && <p>قبضی صادر نشده است.</p>}
    {data?.bills.map(b => <article key={b._id} className="rounded-lg bg-muted p-3 leading-7">
      <bdi>{b.number}</bdi> · {b.isEstimated && 'علی‌الحساب · '}{b.settledBy && 'تسویه مصرف انجام شد · '}{b.settlementNumber && 'تسویه علی‌الحساب · '}{b.total < 0 ? 'اصلاح بستانکار · ' : ''}{statuses[b.status]} · {fmt(b.total)} ریال
      <p>دوره <bdi>{b.start}</bdi> تا <bdi>{b.end}</bdi> · سررسید <bdi>{b.dueOn}</bdi></p>
    </article>)}
  </div>;
}
