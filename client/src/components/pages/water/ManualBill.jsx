import { useState } from 'react';
import { Button } from '@/components/ui/button';
import service from '@/services/waterService';
import { WaterDate } from './WaterDate';
import { selectClass, useRequest } from './water';

const fmt = value => value.toLocaleString('fa-IR');
const statuses = { issued: 'صادرشده', paid: 'تسویه', partial: 'پرداخت ناقص', cancelled: 'باطل شده' };

export default function ManualBill({ id, canIssue, setBusy }) {
  const { data, error, reload } = useRequest(service.billingOptions, id);
  const [values, setValues] = useState({ fromReading: '', toReading: '', dueOn: '' });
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
        setValues({ fromReading: '', toReading: '', dueOn: '' });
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
      </select>
    </label>;
  }
  return <div className="space-y-4">
    {error && <p role="alert">{error}<Button variant="link" onClick={reload}>تلاش مجدد</Button></p>}
    {!data && !error && <p>در حال دریافت…</p>}
    {data && canIssue && (data.readings.length < 2 ? <p>صدور دستی به دو قرائت واقعی نیاز دارد.</p> : <>
      <div className="grid gap-3 sm:grid-cols-2">
        {picker('fromReading', 'قرائت شروع')}
        {picker('toReading', 'قرائت پایان')}
        <WaterDate title="مهلت پرداخت" value={values.dueOn} change={d => change('dueOn', d)} required />
        <Button className="self-end" variant="outline" disabled={!Object.values(values).every(Boolean)}
          onClick={() => submit(false)}>پیش‌نمایش قبض</Button>
      </div>
    </>)}
    {message && <p role="alert" className="text-destructive">{message}</p>}
    {preview && <section className="space-y-3 rounded-xl border p-3">
      {preview.number ? <p role="status" className="font-bold text-emerald-600">قبض <bdi>{preview.number}</bdi> صادر شد.</p>
        : <h3 className="font-bold">پیش‌نمایش · مبالغ به ریال</h3>}
      <p>مصرف {fmt(preview.volume)} مترمکعب · سررسید <bdi>{preview.dueOn}</bdi></p>
      {preview.warnings.map((w, i) => <p role="alert" key={i} className="rounded-lg bg-amber-500/15 p-2">{w}</p>)}
      {preview.lines.map(l => <div key={l.start + l.title} className="border-b pb-2 leading-7">
        <b>{l.title} · {l.tariff}</b> · <bdi>{l.start}</bdi> تا <bdi>{l.end}</bdi> ({fmt(l.days)} روز)
        <p>{fmt(l.quantity)} {l.unit} · نرخ {fmt(l.rate)} · مبلغ {fmt(l.amount)} · مالیات {fmt(l.tax)}</p>
      </div>)}
      <p>قبل از مالیات {fmt(preview.subtotal)} · مالیات {fmt(preview.tax)}</p>
      <p className="text-muted-foreground">مانده قبلی آب پیمانکار (جدا از قبض جاری) · {fmt(preview.previousBalance)}</p>
      <strong className="block">مبلغ این قبض {fmt(preview.total)} ریال</strong>
      {!preview.number && <Button onClick={() => submit(true)}>تأیید و صدور نهایی قبض</Button>}
    </section>}
    <h3 className="font-bold">قبض‌های قبلی انشعاب</h3>
    {data?.bills.length === 0 && <p>قبضی صادر نشده است.</p>}
    {data?.bills.map(b => <article key={b._id} className="rounded-lg bg-muted p-3 leading-7">
      <bdi>{b.number}</bdi> · {statuses[b.status]} · {fmt(b.total)} ریال
      <p>دوره <bdi>{b.start}</bdi> تا <bdi>{b.end}</bdi> · سررسید <bdi>{b.dueOn}</bdi></p>
    </article>)}
  </div>;
}
