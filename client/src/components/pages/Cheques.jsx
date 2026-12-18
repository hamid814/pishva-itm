import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { WaterDate } from './water/WaterDate';
import api from '@/lib/api';
import { useRequest, selectClass } from './water/water';

const load = (_, signal) => api('/cheques', { signal, cache: 'no-store' });
const fmt = n => n.toLocaleString('fa-IR');
const states = { received: 'دریافت‌شده', cleared: 'وصول‌شده', returned: 'برگشتی' };

function ClearanceForm({ accounts, save, cancel }) {
  const [date, setDate] = useState('');
  return <form className="grid gap-3 sm:grid-cols-2" onSubmit={e => {
    e.preventDefault();
    save({ account: new FormData(e.currentTarget).get('account'), clearedOn: date });
  }}>
    <label>حساب وصول<select name="account" className={selectClass} defaultValue="" required>
      <option value="">{accounts.length ? 'انتخاب حساب' : 'حساب فعالی تعریف نشده است'}</option>
      {accounts.map(a => <option key={a._id} value={a._id}>{a.title} · {a.bank} · {a.accountNumber}</option>)}
    </select></label>
    <WaterDate title="تاریخ وصول" value={date} change={setDate} required />
    <div className="sm:col-span-2">
      <Button type="submit" disabled={!date || !accounts.length}>تأیید نهایی وصول</Button>
      <Button type="button" variant="ghost" onClick={cancel}>انصراف</Button>
    </div>
  </form>;
}

export default function Cheques() {
  const { data, error, reload } = useRequest(load);
  const [filter, setFilter] = useState('received');
  const [term, setTerm] = useState('');
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  async function resolve(c, action, details = {}) {
    setBusy(true);
    try {
      await api('/cheques/' + c.payment + '/' + c._id, { method: 'POST', body: { action, version: c.version, ...details } });
      setNotice('وضعیت چک ' + c.number + ' به‌روز شد.');
      setSelected('');
      reload();
    } catch (err) {
      setNotice(err.message);
      if (err.status === 409) reload();
    } finally { setBusy(false); }
  }
  if (error) return <p role="alert">{error}<Button onClick={reload}>تلاش مجدد</Button></p>;
  if (!data) return <p>در حال دریافت چک‌ها…</p>;
  const late = c => c.status === 'received' && c.dueOn < data.today;
  const near = c => c.status === 'received' && !late(c) && c.dueOn <= data.until;
  const rows = data.cheques.filter(c => (!filter || (filter === 'late' ? late(c) :
    filter === 'near' ? near(c) : c.status === filter)) &&
    [c.contractor, c.number, c.bill].some(v => v?.includes(term.trim())));
  return <section dir="rtl" className="max-w-4xl space-y-4 text-sm">
    <h1 className="text-xl font-bold">مدیریت چک‌ها</h1>
    <p>چک‌های پرداخت‌های تأییدشده به ترتیب سررسید نمایش داده می‌شوند. وصول، مبلغ را دوباره از بدهی کم نمی‌کند.</p>
    <div className="flex flex-wrap gap-3">
      <Button variant="outline" className="text-destructive" onClick={() => setFilter('late')}>
        سررسید گذشته · {fmt(data.cheques.filter(late).length)}
      </Button>
      <Button variant="outline" onClick={() => setFilter('near')}>
        امروز تا {fmt(data.chequeDays)} روز آینده · {fmt(data.cheques.filter(near).length)}
      </Button>
      <Button variant="ghost" onClick={reload}>به‌روزرسانی</Button>
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
      <Input value={term} onChange={e => setTerm(e.target.value)} placeholder="طرف قرارداد، شماره چک یا قبض" />
      <select aria-label="وضعیت چک" className={selectClass} value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="">همه چک‌ها</option>
        {Object.entries({ ...states, late: 'سررسید گذشته', near: 'نزدیک سررسید' }).map(([key, title]) =>
          <option key={key} value={key}>{title}</option>)}
      </select>
    </div>
    {notice && <p role="status">{notice}</p>}
    {!rows.length && <p>چکی با این مشخصات پیدا نشد.</p>}
    <fieldset disabled={busy} className="min-w-0 space-y-3">
      {rows.map(c => <article key={c._id} className="space-y-2 break-words rounded-xl border bg-card p-4">
        <strong>{c.contractor} · چک <bdi>{c.number}</bdi> · {fmt(c.amount)} ریال</strong>
        <p>قبض <bdi>{c.bill}</bdi> · بانک ثبت‌شده هنگام دریافت {c.bank} · سررسید <bdi>{c.dueOn}</bdi></p>
        <p className={late(c) ? 'text-destructive' : near(c) ? 'text-amber-600' : ''}>
          {late(c) ? 'سررسید گذشته' : near(c) ? 'نزدیک سررسید' : states[c.status]}
          {c.resolvedAt && ' · ' + c.resolvedBy?.name + ' · تاریخ ثبت ' + new Date(c.resolvedAt).toLocaleDateString('fa-IR')}
        </p>
        {c.status === 'cleared' && (c.clearance ?
          <p>وصول در <bdi>{c.clearance.date}</bdi> · {c.clearance.title} · {c.clearance.bank} · <bdi>{c.clearance.accountNumber}</bdi></p>
          : <p>حساب و تاریخ وصول در سابقه قبلی ثبت نشده است.</p>)}
        {c.reason && <p>دلیل برگشت · {c.reason}</p>}
        {c.resume ? <Button onClick={() => resolve(c, 'resume')}>ادامه برگشت چک</Button> :
          c.status === 'received' && !c.busy && (selected === 'clear-' + c._id ?
            <ClearanceForm accounts={data.accounts} save={values => resolve(c, 'clear', values)} cancel={() => setSelected('')} />
            : selected === c._id ?
            <form className="space-y-2" onSubmit={e => {
              e.preventDefault();
              resolve(c, 'return', { reason: new FormData(e.currentTarget).get('reason') });
            }}>
              <p>از اعتبار {fmt(Math.min(c.amount, c.credit))} ریال کم می‌شود و {fmt(Math.max(0, c.amount - c.credit))} ریال به بدهی آخرین ردیف‌های پرداخت‌شده برمی‌گردد.</p>
              <label>دلیل برگشت<Input required maxLength={1000} name="reason" /></label>
              <Button variant="destructive" type="submit">تأیید نهایی برگشت</Button>
              <Button type="button" variant="ghost" onClick={() => setSelected('')}>انصراف</Button>
            </form> : <div className="flex gap-2">
              {data.canSelectAccount && <Button onClick={() => setSelected('clear-' + c._id)}>ثبت وصول</Button>}
              <Button variant="outline" onClick={() => setSelected(c._id)}>برگشت چک</Button>
            </div>)}
      </article>)}
    </fieldset>
  </section>;
}
