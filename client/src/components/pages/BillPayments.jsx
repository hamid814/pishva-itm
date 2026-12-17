import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import PaymentAllocation from './PaymentAllocation';
import api, { API_BASE_URL } from '@/lib/api';
import { WaterDate } from './water/WaterDate';
import { useRequest, today, selectClass } from './water/water';

const load = (path, signal) => api(path, { signal, cache: 'no-store' });
const methods = { transfer: 'انتقال بانکی / کارت‌به‌کارت', pos: 'کارت‌خوان', gateway: 'درگاه اینترنتی', cheque: 'چک' };
const states = { review: 'در انتظار حسابدار', rejected: 'ردشده', pending: 'در انتظار تأیید مدیر', approved: 'تأییدشده', cancelled: 'باطل شده' };
const fmt = n => n.toLocaleString('fa-IR');
const uniqueId = () => Array.from(crypto.getRandomValues(new Uint8Array(18)), n => n.toString(16).padStart(2, '0')).join('');

export default function BillPayments({ bill, changed }) {
  const [open, setOpen] = useState(false);
  return <section className="space-y-3 rounded-xl border p-3">
    <Button variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>ثبت و سوابق پرداخت</Button>
    {open && <Payments bill={bill} changed={changed} />}
  </section>;
}

export { methods, states };

export function Payments({ bill, changed, paymentId }) {
  const path = '/bills/' + bill._id + '/payments';
  const { data, error, reload } = useRequest(load, path);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [cancel, setCancel] = useState('');
  const payable = ['issued', 'partial'].includes(bill.status) && bill.total > bill.paid;
  async function submit(body, id = '') {
    setBusy(true);
    setNotice('');
    try {
      await api(path + (id ? '/' + id : ''), { method: 'POST', body });
      setNotice(id ? 'وضعیت پرداخت به‌روز شد.' : 'پرداخت ثبت شد.');
      setCancel('');
      reload();
      if (paymentId) changed();
    } catch (err) {
      if (err.data?.excess && window.confirm(err.message + ' پرداخت ثبت شود؟')) {
        return await submit({ ...body, confirmExcess: true });
      }
      setNotice(err.message);
    } finally { setBusy(false); }
  }
  if (error) return <p role="alert">{error}<Button onClick={reload}>تلاش مجدد</Button></p>;
  if (!data) return <p>در حال دریافت پرداخت‌ها…</p>;
  return <fieldset disabled={busy} className="min-w-0 space-y-3">
    <p className="rounded-lg bg-amber-500/10 p-2">پرداخت‌ها تا زمان تخصیص به ردیف‌ها از مانده قبض کسر نمی‌شوند.</p>
    <p>اعتبار تخصیص‌نیافته طرف قرارداد {fmt(data.credit)} ریال</p>
    {notice && <p role="status">{notice}</p>}
    {!paymentId && payable && (data.accounts.length ? <Entry accounts={data.accounts} submit={submit} /> :
      <p>برای ثبت پرداخت، سوپریوزر باید در تنظیمات یک حساب بانکی فعال تعریف کند.</p>)}
    {!paymentId && <h3 className="font-bold">سوابق پرداخت</h3>}
    {!paymentId && data.transfers.map((t, i) => <article key={i} className="space-y-1 rounded-lg bg-muted p-3">
      <strong>تخصیص از قبض <bdi>{t.source}</bdi> · پیگیری <bdi>{t.tracking}</bdi></strong>
      {t.rows.map((r, j) => <p key={j}>{r.service} · {fmt(r.amount)} ریال</p>)}
    </article>)}
    {!data.transfers.length && !data.payments.length && <p>پرداختی ثبت نشده است.</p>}
    {data.payments.filter(p => !paymentId || p._id === paymentId).map(p => <article key={p._id} className="space-y-2 break-words border-t pt-3">
      <strong>{fmt(p.amount)} ریال · {states[p.status]}</strong>
      <p>{methods[p.method]} · <bdi>{p.receivedOn}</bdi> · پیگیری <bdi>{p.tracking}</bdi> · ثبت توسط {p.createdBy?.name}</p>
      <p>{p.destination.title} · {p.destination.bank} · <bdi>{p.destination.accountNumber}</bdi></p>
      {p.cheques.map(c => <p key={c._id}>چک {c.number} · {fmt(c.amount)} ریال · سررسید <bdi>{c.dueOn}</bdi> · {c.status === 'returned' ? 'برگشتی' : c.status === 'cleared' ? 'وصول‌شده' : 'دریافت‌شده'}
        {c.clearance && <> · وصول <bdi>{c.clearance.date}</bdi> · {c.clearance.title} · {c.clearance.bank} · <bdi>{c.clearance.accountNumber}</bdi></>}
      </p>)}
      {p.submittedByContractor && <a className="underline" target="_blank" rel="noreferrer"
        href={API_BASE_URL + '/receipts/' + p._id + '/photo'}>مشاهده تصویر فیش</a>}
      {p.review?.reason && <p>دلیل رد · {p.review.reason}</p>}
      {p.approval?.by && <p>تأیید توسط {p.approval.by.name}</p>}
      {p.cancellation?.reason && <p>ابطال توسط {p.cancellation.by?.name ?? 'سیستم'} · {p.cancellation.reason}</p>}
      <PaymentAllocation payment={p} bills={data.bills} canReverse={data.canCancel} path={path} done={async message => {
        setNotice(message);
        reload();
        await changed();
      }} />
      {data.canApprove && p.status === 'pending' &&
        <Button onClick={() => submit({ action: 'approve' }, p._id)}>تأیید پرداخت</Button>}
      {data.canCancel && !p.operation && !p.allocations?.length && ['approved', 'pending'].includes(p.status) && (cancel !== p._id ?
        <Button variant="outline" onClick={() => setCancel(p._id)}>ابطال پرداخت</Button> :
        <form className="space-y-2" onSubmit={e => {
          e.preventDefault();
          submit({ action: 'cancel', reason: new FormData(e.currentTarget).get('reason') }, p._id);
        }}>
          <label>دلیل ابطال<Input name="reason" required /></label>
          <Button type="submit" variant="destructive">تأیید ابطال</Button>
          <Button type="button" variant="ghost" onClick={() => setCancel('')}>انصراف</Button>
        </form>)}
    </article>)}
  </fieldset>;
}

function Entry({ accounts, submit }) {
  const [requestId] = useState(uniqueId);
  const [method, setMethod] = useState('transfer');
  const [receivedOn, setReceivedOn] = useState(today);
  const [rows, setRows] = useState([{ id: 0, dueOn: '' }]);
  function save(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const cheques = method === 'cheque' ? rows.map(r => ({
      number: form.get('number' + r.id), amount: form.get('value' + r.id), dueOn: r.dueOn,
    })) : [];
    submit({ requestId, method, receivedOn, cheques, amount: form.get('amount'),
      account: form.get('account'), tracking: form.get('tracking') });
  }
  return <form className="grid gap-3 sm:grid-cols-2" onSubmit={save}>
    <label>روش پرداخت<select className={selectClass} value={method} onChange={e => setMethod(e.target.value)}>
      {Object.entries(methods).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
    </select></label>
    <WaterDate title="تاریخ دریافت" value={receivedOn} change={setReceivedOn} required />
    <label className="sm:col-span-2">حساب مقصد<select className={selectClass} name="account" required defaultValue="">
      <option value="">انتخاب حساب</option>
      {accounts.map(a => <option key={a._id} value={a._id}>{a.title} · {a.bank} · {a.accountNumber}</option>)}
    </select></label>
    <label>مبلغ کل (ریال)<Input name="amount" inputMode="numeric" required /></label>
    <label>شماره پیگیری<Input name="tracking" required /></label>
    {method === 'cheque' && <div className="space-y-2 sm:col-span-2">
      {rows.map(r => <div key={r.id} className="grid gap-2 rounded-lg border p-2 sm:grid-cols-2">
        <label>شماره چک<Input name={'number' + r.id} required /></label>
        <label>مبلغ چک (ریال)<Input name={'value' + r.id} inputMode="numeric" required /></label>
        <WaterDate title="سررسید چک" required value={r.dueOn}
          change={dueOn => setRows(rows.map(c => c === r ? { ...c, dueOn } : c))} />
        {rows.length > 1 && <Button type="button" variant="ghost" onClick={() => setRows(rows.filter(c => c !== r))}>حذف چک</Button>}
      </div>)}
      <Button type="button" variant="outline" onClick={() => setRows([...rows, { id: rows.at(-1).id + 1, dueOn: '' }])}>افزودن چک</Button>
    </div>}
    <Button type="submit" className="sm:col-span-2">ثبت پرداخت</Button>
  </form>;
}
