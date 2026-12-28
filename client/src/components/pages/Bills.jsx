import { lastDay, methodName, period } from './charge/charge';
import { serviceLabels as services } from './billing/services';
import BillPayments from './BillPayments';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'wouter';
import { ChevronDown, Printer, ReceiptText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { useStore } from '@/store/store';
import api from '@/lib/api';
import { useRequest, selectClass, numbers, fa } from './water/water';

const list = (params, signal) => api('/bills?' + new URLSearchParams(params), { signal, cache: 'no-store' });
const details = (id, signal) => api('/bills/' + id, { signal, cache: 'no-store' });
const states = { draft: 'پیش‌نویس', issued: 'صادرشده', partial: 'پرداخت ناقص', paid: 'تسویه', cancelled: 'باطل شده', overdue: 'سررسید گذشته' };
const fmt = n => n.toLocaleString('fa-IR');
const balance = b => ['issued', 'partial'].includes(b.status) ? b.total - b.paid : 0;

export default function Bills() {
  const permissions = useStore(s => s.user?.permissions ?? []);
  return permissions.includes('bills.read') ? <List canCancel={permissions.includes('bills.cancel')} />
    : <p role="alert">اجازه مشاهده قبوض را ندارید.</p>;
}

function List({ canCancel }) {
  const smart = useStore(s => s.user.permissions.includes('bills.autoCreate'));
  const files = useStore(s => s.user.permissions.includes('users.read'));
  const [params, setParams] = useState({ page: 1 });
  const [id, setId] = useState('');
  const [notice, setNotice] = useState('');
  const { data, error, reload } = useRequest(list, params);
  const page = n => setParams({ ...params, page: n });
  return <div dir="rtl" className="space-y-4 text-sm">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="flex items-center gap-2 text-xl font-bold"><ReceiptText />مدیریت قبوض</h1>
      <Link href="/bill-batches" className="text-primary underline">عملیات صدور گروهی</Link>
      {smart && <Link href="/bills/smart" className="rounded-lg bg-primary px-4 py-2 text-primary-foreground">صدور هوشمند آب</Link>}
    </header>
    <form className="grid gap-2 rounded-xl border bg-card p-3 lg:grid-cols-[2fr_1fr_1fr_auto_auto]"
      onSubmit={e => {
        e.preventDefault();
        setNotice('');
        setParams({ ...Object.fromEntries(new FormData(e.currentTarget)), page: 1 });
      }} onReset={() => setParams({ page: 1 })}>
      <Input name="search" maxLength={120} placeholder="شماره قبض، طرف قرارداد یا شماره قرارداد" />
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
                {['شماره قبض', 'طرف قرارداد و خدمات', 'صدور / سررسید', 'مبلغ', 'مانده', 'وضعیت', 'عملیات'].map(t => <th key={t}>{t}</th>)}
              </tr></thead>
              <tbody className="divide-y">{data.bills.map(b => <tr key={b._id}>
                <td><bdi>{b.number || 'پیش‌نویس'}</bdi></td>
                <td>{files && b.contractor ? <Link className="text-primary underline" href={`/users/${b.contractor._id}/file`}>{b.contractor.name}</Link> : b.contractor?.name}
                  <p className="text-xs text-muted-foreground">{b.services.join('، ')}</p>
                  {b.chargePeriod && <bdi className="text-xs">{period(b.chargePeriod)}</bdi>}</td>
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

function Fields({ items }) {
  return <dl className="grid grid-cols-2 gap-3 break-words md:grid-cols-3">
    {items.map(([label, value]) => <div key={label} className="min-w-0">
      <dt className="mb-1 text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium"><bdi>{value || '—'}</bdi></dd>
    </div>)}
  </dl>;
}

function BillLines({ bill, printing }) {
  const columns = 'grid-cols-3 items-center gap-2 px-3 py-3 md:grid-cols-[2rem_1.6fr_1fr_1fr_1fr_1rem]';
  const amounts = ['مبلغ نهایی', 'پرداخت‌شده', 'مانده'];
  return <section className="min-w-0 space-y-3">
    <h3 className="font-bold">خدمات <span className="text-xs font-normal text-muted-foreground">({fmt(bill.lines.length)})</span></h3>
    <div className="divide-y overflow-hidden rounded-xl border">
      <div className={columns + ' hidden bg-muted text-xs text-muted-foreground md:grid'}>
        <span>ردیف</span><span>شرح خدمت</span>
        {amounts.map(label => <span className="text-left" key={label}>{label}</span>)}
      </div>
      {bill.lines.map((line, i) => {
        const water = line.water;
        const remaining = ['issued', 'partial'].includes(bill.status) ? line.total - line.paid : 0;
        return <details key={line._id} open={printing} className="group print:break-inside-avoid">
          <summary className={columns + ' grid cursor-pointer list-none hover:bg-muted/50 focus-visible:outline-offset-[-2px] [&::-webkit-details-marker]:hidden'}>
            <span className="hidden text-muted-foreground md:block">{fmt(i + 1)}</span>
            <span className="col-span-2 min-w-0 break-words font-medium md:col-span-1">
              <span className="md:hidden">{fmt(i + 1)}. </span>
              {line.serviceTitle} {water?.isEstimated && '(علی‌الحساب)'}
              <span className="mt-1 block text-xs font-normal text-muted-foreground">قرارداد {numbers(line)}</span>
            </span>
            <ChevronDown aria-hidden className="col-start-3 row-start-1 size-4 justify-self-end transition-transform group-open:rotate-180 md:col-start-6 print:hidden" />
            {[line.total, line.paid, remaining].map((value, j) =>
              <span key={amounts[j]} className="min-w-0 break-all text-xs tabular-nums md:text-left md:text-sm">
                <span className="mb-1 block text-muted-foreground md:hidden">{amounts[j]}</span>
                <bdi>{fmt(value)}</bdi>
              </span>)}
          </summary>
          <div className="space-y-3 border-t bg-muted/40 p-4">
            {line.description && <p className="whitespace-pre-line break-words">{line.description}</p>}
            <Fields items={[
              ...(water ? [['شروع دوره', water.start], ['پایان دوره', water.end], ['مدت دوره', fmt(water.days) + ' روز']] : []),
              ...(line.charge ? [['شروع دوره', line.charge.start], ['پایان دوره', lastDay(line.charge.end)],
                ['روزهای مشمول', fmt(line.charge.days)], ['روش', methodName[line.charge.calculationMethod]],
                ['تعرفه', line.charge.tariffTitle], ['مساحت زمین', fmt(line.charge.area)],
                ['تخفیف', fmt(line.discount ?? 0)], ['خالص', fmt(line.total)]] : []),
              ['مقدار', fmt(line.quantity) + ' ' + line.unit], ['نرخ واحد', fmt(line.rate)],
              ['مبلغ پایه', fmt(line.amount)], ['مالیات', fmt(line.tax)],
              ...(line.deduction + line.deductedTax > 0 ?
                [['کسر علی‌الحساب', fmt(line.deduction)], ['کسر مالیات', fmt(line.deductedTax)]] : []),
            ]} />
          </div>
        </details>;
      })}
    </div>
  </section>;
}

export function BillOverview({ bill: b, printing }) {
  const due = balance(b);
  const contracts = [...new Set(b.lines.flatMap(line => line.contracts.map(c => c.contractNumber)))];
  const green = 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300';
  return <>
    <section className="space-y-3 rounded-xl border p-4">
      <div className="flex items-center justify-between">
        <h3 className="font-bold">مشخصات قبض</h3>
        <span className="rounded-full bg-muted px-3 py-1 text-xs">{states[b.status]}</span>
      </div>
      <Fields items={[
        ['طرف قرارداد', b.contractor?.name], ['شماره قرارداد', contracts.map(fa).join('، ')],
        ['نوع صدور', b.issuance === 'smart' ? 'هوشمند' : 'دستی'],
        ['تاریخ صدور', b.issuedOn], ['سررسید', b.dueOn], ...(b.issuedBy ? [['صادرکننده', b.issuedBy.name]] : []),
      ]} />
      {b.settlementNumber && <p>تسویه قبض علی‌الحساب <bdi>{b.settlementNumber}</bdi></p>}
      {b.description && <p className="whitespace-pre-line break-words border-t pt-3">{b.description}</p>}
    </section>
    {b.status === 'draft' && b.batch && <Link href={'/bill-batches/' + b.batch} className="text-primary underline">ادامه و ویرایش پیش‌نویس در عملیات صدور</Link>}
    <BillLines bill={b} printing={printing} />
    <section className="space-y-3 print:break-inside-avoid">
      <h3 className="font-bold">خلاصه مالی <span className="text-xs font-normal text-muted-foreground">(ریال)</span></h3>
      <div className="grid gap-2 sm:grid-cols-3">
        {[
          ['مبلغ کل', b.total, 'bg-muted'],
          ['پرداخت‌شده', b.paid, green],
          [due < 0 ? 'بستانکاری این تسویه' : 'مانده این قبض', Math.abs(due),
            due > 0 ? 'bg-destructive/10 text-destructive' : green],
        ].map(([label, value, color]) => <div key={label} className={'flex items-center justify-between gap-2 rounded-xl p-3 sm:flex-col sm:items-start ' + color}>
          <span className="text-xs">{label}</span><bdi className="break-all text-base font-bold">{fmt(value)}</bdi>
        </div>)}
      </div>
      <Fields items={[['قبل از مالیات', fmt(b.subtotal)], ['مالیات', fmt(b.tax)], ['مانده قبلی هنگام صدور', fmt(b.previousBalance)]]} />
    </section>
  </>;
}

export function Cancellation({ bill: b }) {
  if (b.cancellation?.at && !b.cancellation.by && !b.cancellation.reason) {
    return <p>تاریخ ابطال {new Date(b.cancellation.at).toLocaleString('fa-IR')}</p>;
  }
  return b.cancellation && <p className="break-words rounded-lg bg-muted p-3">ابطال توسط {b.cancellation.by?.name} در {new Date(b.cancellation.at).toLocaleString('fa-IR')} · {b.cancellation.reason}</p>;
}

export function PrintableBill({ bill, company }) {
  if (bill.status === 'draft') return null;
  const rows = [
    [['nationalId', 'شناسه ملی'], ['registrationNumber', 'شماره ثبت'], ['economicCode', 'کد اقتصادی']],
    [['phone', 'تلفن'], ['postalCode', 'کد پستی']],
    [['address', 'نشانی']],
  ].map(row => row.filter(([key]) => company?.[key])).filter(row => row.length);
  return createPortal(<article dir="rtl" className="bill-print hidden space-y-4 text-sm print:block">
    <header className="break-inside-avoid rounded-xl border-2 [overflow-wrap:anywhere]">
      <div className="flex items-center justify-between gap-4 px-4 py-3">
        {company?.name && <strong className="text-lg">{company.name}</strong>}
        <h1 className="shrink-0 font-bold">قبض <bdi>{bill.number}</bdi></h1>
        <span className="shrink-0 text-xs">مبالغ به ریال</span>
      </div>
      {rows.map(row => <dl key={row[0][0]} className="flex border-t">
        {row.map(([key, label]) => <div key={key} className="min-w-0 flex-1 border-s px-4 py-2 first:border-s-0">
          <dt className="text-xs">{label}</dt>
          <dd className={key === 'address' ? 'flex-1' : 'ms-auto tabular-nums'}>
            <bdi dir={key === 'address' ? 'auto' : 'ltr'}>{company[key]}</bdi>
          </dd>
        </div>)}
      </dl>)}
    </header>
    <BillOverview bill={bill} printing />
    <Cancellation bill={bill} />
    <footer className="mx-auto min-h-[32mm] w-[75mm] max-w-full break-inside-avoid p-3 text-center text-xs font-medium">
      مهر و امضا
    </footer>
  </article>, document.body);
}

export function Details({ id, close, canCancel, done, refresh }) {
  const { data, error, reload } = useRequest(details, id);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [updated, setUpdated] = useState(null);
  const b = (updated ?? data)?.bill;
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
    <DialogContent dir="rtl" className="max-h-[90dvh] grid-cols-1 gap-5 overflow-y-auto text-sm sm:max-w-4xl sm:p-6">
      <DialogHeader className="border-b pb-3 pl-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <DialogTitle>جزئیات قبض <bdi>{b?.number}</bdi></DialogTitle>
          {b && b.status !== 'draft' && !error && <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => window.print()}>
            <Printer />چاپ قبض
          </Button>}
        </div>
        <DialogDescription>مبالغ به ریال است. برای دیدن جزئیات محاسبه، ردیف خدمت را باز کنید.</DialogDescription>
      </DialogHeader>
      {error ? <p role="alert">{error}<Button variant="link" onClick={reload}>تلاش مجدد</Button></p>
        : !b ? <p>در حال دریافت…</p> : <>
          <BillOverview bill={b} />
          <PrintableBill bill={b} company={(updated ?? data)?.company} />
          {b.status !== 'draft' && <h3 className="border-t pt-4 font-bold">پرداخت‌ها و عملیات</h3>}
          {b.status !== 'draft' && <BillPayments bill={b} changed={async () => {
            refresh();
            setUpdated(await details(id));
          }} />}
          <Cancellation bill={b} />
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
