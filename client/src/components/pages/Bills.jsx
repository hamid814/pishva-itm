import BillPayments from './BillPayments';
import { useState } from 'react';
import { Link } from 'wouter';
import { ReceiptText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { useStore } from '@/store/store';
import api from '@/lib/api';
import { useRequest, selectClass, numbers } from './water/water';

const list = (params, signal) => api('/bills?' + new URLSearchParams(params), { signal, cache: 'no-store' });
const details = (id, signal) => api('/bills/' + id, { signal, cache: 'no-store' });
const states = { draft: 'پیش‌نویس', issued: 'صادرشده', partial: 'پرداخت ناقص', paid: 'تسویه', cancelled: 'باطل شده', overdue: 'سررسید گذشته' };
const services = { water: 'مصرف آب', 'water-fee': 'آبونمان', charge: 'شارژ', sewage: 'فاضلاب', waste: 'زباله', asphalt: 'آسفالت' };
const fmt = n => n.toLocaleString('fa-IR');
const balance = b => ['issued', 'partial'].includes(b.status) ? b.total - b.paid : 0;

export default function Bills() {
  const permissions = useStore(s => s.user?.permissions ?? []);
  return permissions.includes('bills.read') ? <List canCancel={permissions.includes('bills.cancel')} />
    : <p role="alert">اجازه مشاهده قبوض را ندارید.</p>;
}

function List({ canCancel }) {
  const smart = useStore(s => s.user.permissions.includes('bills.autoCreate'));
  const [params, setParams] = useState({ page: 1 });
  const [id, setId] = useState('');
  const [notice, setNotice] = useState('');
  const { data, error, reload } = useRequest(list, params);
  const page = n => setParams({ ...params, page: n });
  return <div dir="rtl" className="space-y-4 text-sm">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="flex items-center gap-2 text-xl font-bold"><ReceiptText />مدیریت قبوض</h1>
      {smart && <Link href="/bills/smart" className="rounded-lg bg-primary px-4 py-2 text-primary-foreground">صدور هوشمند آب</Link>}
    </header>
    <form className="grid gap-2 rounded-xl border bg-card p-3 lg:grid-cols-[2fr_1fr_1fr_auto_auto]"
      onSubmit={e => {
        e.preventDefault();
        setNotice('');
        setParams({ ...Object.fromEntries(new FormData(e.currentTarget)), page: 1 });
      }} onReset={() => setParams({ page: 1 })}>
      <Input name="search" maxLength={120} placeholder="شماره قبض، پیمانکار یا شماره قرارداد" />
      {[['status', 'همه وضعیت‌ها', states], ['service', 'همه خدمات', services]].map(([key, title, opts]) =>
        <select key={key} name={key} className={selectClass} aria-label={title}>
          <option value="">{title}</option>
          {Object.entries(opts).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>)}
      <Button type="submit">جست‌وجو</Button>
      <Button type="reset" variant="outline">پاک کردن</Button>
    </form>
    {notice && <p role="status">{notice}</p>}
    {error ? <p role="alert">{error}<Button variant="link" onClick={reload}>تلاش مجدد</Button></p>
      : !data ? <p>در حال دریافت…</p> : <>
        <p>{fmt(data.total)} قبض · مبالغ به ریال</p>
        {!data.bills.length ? <p className="rounded-xl border border-dashed p-8 text-center">قبضی پیدا نشد.</p> :
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full whitespace-nowrap text-right [&_td]:p-3 [&_th]:p-3">
              <thead className="bg-muted"><tr>
                {['شماره قبض', 'پیمانکار و خدمات', 'صدور / سررسید', 'مبلغ', 'مانده', 'وضعیت', 'عملیات'].map(t => <th key={t}>{t}</th>)}
              </tr></thead>
              <tbody className="divide-y">{data.bills.map(b => <tr key={b._id}>
                <td><bdi>{b.number}</bdi></td>
                <td>{b.contractor?.name}<p className="text-xs text-muted-foreground">{b.services.join('، ')}</p></td>
                <td><bdi>{b.issuedOn}</bdi><br /><bdi>{b.dueOn}</bdi></td>
                <td>{b.total < 0 ? 'بستانکار ' : ''}{fmt(Math.abs(b.total))}</td><td>{fmt(balance(b))}</td>
                <td>{states[b.status]}{b.overdue && <p className="text-destructive">{states.overdue}</p>}</td>
                <td><Button variant="outline" onClick={() => { setNotice(''); setId(b._id); }}>جزئیات</Button></td>
              </tr>)}</tbody>
            </table>
          </div>}
        {data.pages > 1 && <div className="flex items-center gap-3">
          <Button variant="outline" disabled={params.page === 1} onClick={() => page(params.page - 1)}>قبلی</Button>
          {fmt(params.page)} از {fmt(data.pages)}
          <Button variant="outline" disabled={params.page >= data.pages} onClick={() => page(params.page + 1)}>بعدی</Button>
        </div>}
      </>}
    {id && <Details id={id} canCancel={canCancel} refresh={reload} close={() => setId('')} done={number => {
      setId('');
      setNotice('قبض ' + number + ' باطل شد.');
      if (params.page > 1 && data.bills.length === 1 && params.status) page(params.page - 1);
      else reload();
    }} />}
  </div>;
}

function Details({ id, close, canCancel, done, refresh }) {
  const { data, error, reload } = useRequest(details, id);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [updated, setUpdated] = useState(null);
  const b = updated ?? data?.bill;
  async function cancel(e) {
    e.preventDefault();
    const reason = new FormData(e.currentTarget).get('reason');
    setBusy(true);
    try {
      await api('/bills/' + id + '/cancel', { method: 'POST', body: { reason } });
      done(b.number);
    } catch (err) {
      setMessage(err.message);
      if (err.status === 409) { setUpdated(null); reload(); }
    } finally { setBusy(false); }
  }
  return <Dialog open onOpenChange={open => { if (!open && !busy) close(); }}>
    <DialogContent dir="rtl" className="max-h-[90vh] overflow-y-auto text-sm sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>جزئیات قبض <bdi>{b?.number}</bdi></DialogTitle>
        <DialogDescription>{b?.contractor?.name} · مبالغ به ریال</DialogDescription>
      </DialogHeader>
      {error ? <p role="alert">{error}<Button variant="link" onClick={reload}>تلاش مجدد</Button></p>
        : !b ? <p>در حال دریافت…</p> : <>
          <p>{states[b.status]} · {b.issuance === 'smart' ? 'هوشمند' : 'دستی'} · صادرکننده {b.issuedBy?.name} · صدور <bdi>{b.issuedOn}</bdi> · سررسید <bdi>{b.dueOn}</bdi></p>
          {b.settlementNumber && <p>تسویه قبض علی‌الحساب <bdi>{b.settlementNumber}</bdi></p>}
          {b.lines.map(l => <section key={l._id} className="rounded-lg border p-3 leading-7">
            <strong>{l.serviceTitle} {l.water?.isEstimated && '(علی‌الحساب)'} · قرارداد {numbers(l)}</strong>
            {l.water && <p><bdi>{l.water.start}</bdi> تا <bdi>{l.water.end}</bdi> · {fmt(l.water.days)} روز</p>}
            <p>{l.description}</p>
            <p>{fmt(l.quantity)} {l.unit} · نرخ {fmt(l.rate)} · مبلغ {fmt(l.amount)} · مالیات {fmt(l.tax)}</p>
            {l.deduction + l.deductedTax > 0 && <p>کسر علی‌الحساب {fmt(l.deduction)} · کسر مالیات {fmt(l.deductedTax)}</p>}
            <p>جمع {fmt(l.total)} · پرداخت {fmt(l.paid)}</p>
          </section>)}
          <p>قبل از مالیات {fmt(b.subtotal)} · مالیات {fmt(b.tax)} · جمع {fmt(b.total)}</p>
          <p>مانده قبلی هنگام صدور {fmt(b.previousBalance)} · پرداخت {fmt(b.paid)}</p>
          <strong>{balance(b) < 0 ? 'بستانکاری این تسویه' : 'مانده این قبض'} {fmt(Math.abs(balance(b)))} ریال</strong>
          {b.status !== 'draft' && <BillPayments bill={b} changed={async () => {
            refresh();
            setUpdated((await details(id)).bill);
          }} />}
          {b.description && <p>{b.description}</p>}
          {b.cancellation && <p className="break-words rounded-lg bg-muted p-3">ابطال توسط {b.cancellation.by?.name} در {new Date(b.cancellation.at).toLocaleString('fa-IR')} · {b.cancellation.reason}</p>}
          {canCancel && b.status !== 'cancelled' && b.status !== 'draft' && (b.paid > 0
            ? <p>برای ابطال باید ابتدا تخصیص پرداخت برگشت داده شود.</p>
            : !confirm ? <Button variant="outline" onClick={() => setConfirm(true)}>ابطال قبض</Button>
            : <form onSubmit={cancel} className="space-y-3">
              <p>با ابطال، مبلغ این قبض از بدهی خارج می‌شود و امکان صدور مجدد فراهم می‌شود.</p>
              <label>دلیل ابطال<Input required name="reason" maxLength={1000} disabled={busy} /></label>
              <Button type="submit" disabled={busy} variant="destructive">تأیید نهایی ابطال</Button>
              <Button type="button" disabled={busy} variant="ghost" onClick={() => setConfirm(false)}>انصراف</Button>
            </form>)}
        </>}
      {message && <p role="alert" className="text-destructive">{message}</p>}
    </DialogContent>
  </Dialog>;
}
