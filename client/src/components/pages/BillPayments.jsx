import { useState } from 'react';
import { ChevronDown, PlusCircle, Wallet, History } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import PaymentAllocation from './PaymentAllocation';
import api, { API_BASE_URL } from '@/lib/api';
import { WaterDate } from './water/WaterDate';
import { useRequest, today, selectClass } from './water/water';

import { methods, states } from './paymentLabels';

const load = (path, signal) => api(path, { signal, cache: 'no-store' });
const fmt = n => n.toLocaleString('fa-IR');
const uniqueId = () => Array.from(crypto.getRandomValues(new Uint8Array(18)), n => n.toString(16).padStart(2, '0')).join('');

export default function BillPayments({ bill, changed }) {
  const [open, setOpen] = useState(false);
  return <section className="min-w-0 space-y-4">
    <Button variant="outline" className="h-12 w-full justify-start rounded-xl px-4" aria-expanded={open} onClick={() => setOpen(!open)}>
      <Wallet />ثبت و سوابق پرداخت
      <ChevronDown className={'mr-auto transition-transform ' + (open ? 'rotate-180' : '')} />
    </Button>
    {open && <Payments bill={bill} changed={changed} />}
  </section>;
}

const badges = {
  approved: 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300',
  cancelled: 'bg-muted text-muted-foreground',
  rejected: 'bg-destructive/10 text-destructive',
};

function PaymentRow({ payment: p, standalone, children }) {
  const summary = <>
    <span className="min-w-0">
      <strong className="block tabular-nums">{fmt(p.amount)} ریال</strong>
      <span className="text-xs text-muted-foreground">{methods[p.method]}</span>
    </span>
    <span className="col-span-3 row-start-2 flex flex-wrap gap-x-3 text-xs text-muted-foreground sm:col-span-1 sm:row-auto sm:flex-col">
      <bdi>{p.receivedOn}</bdi>
      <span>پیگیری <bdi>{p.tracking}</bdi></span>
    </span>
    <span className={'justify-self-end rounded-full px-2 py-1 text-center text-xs ' +
      (badges[p.status] ?? 'bg-amber-500/15 text-amber-800 dark:text-amber-300')}>{states[p.status]}</span>
  </>;
  const content = <div className="space-y-3 border-t p-3">
    <dl className="grid gap-3 text-sm sm:grid-cols-3">
      {[
        ['حساب مقصد', p.destination.title], ['بانک', p.destination.bank],
        ['شماره حساب', p.destination.accountNumber], ['ثبت‌کننده', p.createdBy?.name],
        ['تأییدکننده', p.approval?.by?.name],
      ].map(([label, value]) => value && <div key={label} className="min-w-0">
        <dt className="mb-1 text-xs text-muted-foreground">{label}</dt>
        <dd><bdi>{value}</bdi></dd>
      </div>)}
    </dl>
    {children}
  </div>;
  const grid = 'grid grid-cols-[1fr_auto_1rem] items-center gap-2 p-3 sm:grid-cols-[1.2fr_1fr_auto_1rem]';
  return standalone ? <article className="break-words rounded-xl border">
    <div className={grid}>{summary}</div>{content}
  </article> : <details className="group min-w-0 break-words">
    <summary className={grid + ' cursor-pointer list-none hover:bg-muted/50 [&::-webkit-details-marker]:hidden'}>
      {summary}
      <ChevronDown aria-hidden className="size-4 transition-transform group-open:rotate-180" />
    </summary>
    {content}
  </details>;
}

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
    <div className="space-y-2 rounded-xl bg-muted/60 p-4">
      <p className="flex flex-wrap items-center justify-between gap-2">
        اعتبار تخصیص‌نیافته طرف قرارداد
        <strong className="text-base tabular-nums">{fmt(data.credit)} ریال</strong>
      </p>
      <p className="text-xs leading-5 text-muted-foreground">مبلغ پرداخت پس از تخصیص به ردیف‌ها از مانده قبض کسر می‌شود.</p>
    </div>
    {notice && <p className="rounded-lg border p-3" role="status">{notice}</p>}
    {!paymentId && payable && (!data.canSelectAccount ?
      <p>برای ثبت پرداخت به مجوز مشاهده حساب‌های شرکت نیاز دارید.</p> :
      data.accounts.length ? <details className="group rounded-xl border border-primary/30">
        <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl bg-primary/5 p-3 font-medium text-primary [&::-webkit-details-marker]:hidden">
          <PlusCircle size={18} />ثبت پرداخت جدید
          <ChevronDown className="mr-auto size-4 transition-transform group-open:rotate-180" />
        </summary>
        <Entry accounts={data.accounts} submit={submit} />
      </details> :
      <p>برای ثبت پرداخت، سوپریوزر باید در تنظیمات یک حساب بانکی فعال تعریف کند.</p>)}
    {!paymentId && data.transfers.length > 0 && <h4 className="font-bold">تخصیص از سایر قبوض</h4>}
    {!paymentId && data.transfers.map((t, i) => <article key={i} className="space-y-1 break-words rounded-lg bg-muted p-3">
      <strong>تخصیص از قبض <bdi>{t.source}</bdi> · پیگیری <bdi>{t.tracking}</bdi></strong>
      {t.rows.map((r, j) => <p key={j}>{r.service} · {fmt(r.amount)} ریال</p>)}
    </article>)}
    {!paymentId && <h4 className="flex items-center gap-2 pt-2 font-bold">
      <History size={17} />سوابق پرداخت
      <span className="rounded-full bg-muted px-2 text-xs">{fmt(data.payments.length)}</span>
    </h4>}
    <div className={paymentId ? '' : 'divide-y overflow-hidden rounded-xl border'}>
    {!data.payments.length && <p className="p-5 text-center text-muted-foreground">پرداختی برای این قبض ثبت نشده است.</p>}
    {data.payments.filter(p => !paymentId || p._id === paymentId).map(p => <PaymentRow key={p._id} payment={p} standalone={!!paymentId}>
      {p.cheques.map(c => <p key={c._id}>چک {c.number} · {fmt(c.amount)} ریال · سررسید <bdi>{c.dueOn}</bdi> · {c.status === 'returned' ? 'برگشتی' : c.status === 'cleared' ? 'وصول‌شده' : 'دریافت‌شده'}
        {c.clearance && <> · وصول <bdi>{c.clearance.date}</bdi> · {c.clearance.title} · {c.clearance.bank} · <bdi>{c.clearance.accountNumber}</bdi></>}
      </p>)}
      {p.submittedByContractor && <a className="underline" target="_blank" rel="noreferrer"
        href={API_BASE_URL + '/receipts/' + p._id + '/photo'}>مشاهده تصویر فیش</a>}
      {p.review?.reason && <p>دلیل رد · {p.review.reason}</p>}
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
    </PaymentRow>)}
    </div>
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
  return <form className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 [&_label]:min-w-0 [&_label]:space-y-1.5" onSubmit={save}>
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
