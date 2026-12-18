import { useState } from 'react';
import { useSearch } from 'wouter';
import { ChevronDown, History, Printer, ReceiptText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import api, { API_BASE_URL } from '@/lib/api';
import { BillOverview, Cancellation, PrintableBill } from './Bills';
import { methods, states } from './paymentLabels';
import { useRequest } from './water/water';

const load = (id, signal) => api('/receipts/bills/' + id, { signal, cache: 'no-store' });
const fmt = n => n.toLocaleString('fa-IR');
const billStates = { issued: 'صادرشده', partial: 'پرداخت ناقص', paid: 'تسویه‌شده', cancelled: 'باطل‌شده' };
const balance = b => ['issued', 'partial'].includes(b.status) ? b.total - b.paid : 0;

function Status({ code }) {
  const color = ['paid', 'approved'].includes(code) ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
    : code === 'cancelled' ? 'bg-muted text-muted-foreground'
    : code === 'rejected' ? 'bg-destructive/10 text-destructive'
    : code === 'issued' ? 'bg-primary/10 text-primary' : 'bg-amber-500/10 text-amber-800 dark:text-amber-300';
  return <span className={'inline-block rounded-full px-2.5 py-1 text-xs ' + color}>{billStates[code] ?? states[code]}</span>;
}

function Deposits({ receipts, billId }) {
  const rows = billId ? receipts.filter(r => r.bill?._id === billId || r.allocations?.some(a => a.bill === billId)) : receipts;
  return <section className="min-w-0 space-y-3">
    <h3 className="flex items-center gap-2 font-bold">
      <History size={18} />{billId ? 'پرداخت‌های این قبض' : 'سوابق واریزی‌ها'}
      <span className="rounded-full bg-muted px-2 text-xs">{fmt(rows.length)}</span>
    </h3>
    {!rows.length ? <p className="rounded-xl border border-dashed p-5 text-center text-muted-foreground">واریزی ثبت نشده است.</p> :
      <div className="divide-y rounded-xl border bg-card">
        {rows.map(r => {
          const allocated = r.allocations?.reduce((sum, a) => sum + (a.bill === billId ? a.amount : 0), 0) ?? 0;
          return <details key={r._id} className="group break-words">
            <summary className="grid cursor-pointer list-none grid-cols-[1fr_auto_1rem] items-center gap-3 rounded-xl p-3 hover:bg-muted/50 md:grid-cols-[1fr_1fr_1fr_auto_1rem] [&::-webkit-details-marker]:hidden">
              <span className="min-w-0">
                <strong>{fmt(r.amount)} ریال</strong>
                <span className="block text-xs text-muted-foreground">{methods[r.method]}</span>
              </span>
              <span className="col-span-3 row-start-2 text-xs md:col-span-1 md:row-auto">
                قبض <bdi>{r.bill?.number}</bdi>
                {billId && <span className="block">سهم این قبض {fmt(allocated)} ریال</span>}
              </span>
              <span className="col-span-3 row-start-3 min-w-0 text-xs md:col-span-1 md:row-auto">
                <bdi>{r.receivedOn}</bdi> · پیگیری <bdi>{r.tracking}</bdi>
              </span>
              <Status code={r.status} />
              <ChevronDown size={16} className="transition-transform group-open:rotate-180" />
            </summary>
            <div className="space-y-2 border-t bg-muted/40 p-3">
              <p>حساب مقصد · {r.destination.title} · {r.destination.bank} · <bdi>{r.destination.accountNumber}</bdi></p>
              {r.review?.reason && <p className="text-destructive">دلیل رد · {r.review.reason}</p>}
              {r.submittedByContractor && <a className="text-primary underline" target="_blank" rel="noreferrer"
                href={API_BASE_URL + '/receipts/' + r._id + '/photo'}>مشاهده تصویر فیش</a>}
            </div>
          </details>;
        })}
      </div>}
  </section>;
}

function MyBillDetails({ id, close, receipts, pay, canPay }) {
  const { data, error, reload } = useRequest(load, id);
  const bill = data?.bill;
  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DialogContent dir="rtl" className="max-h-[90dvh] grid-cols-1 gap-5 overflow-y-auto text-sm sm:max-w-4xl sm:p-6">
      <DialogHeader className="border-b pb-3 pl-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <DialogTitle>جزئیات قبض <bdi>{bill?.number}</bdi></DialogTitle>
          {bill && <Button variant="outline" size="sm" onClick={() => window.print()}><Printer />چاپ قبض</Button>}
        </div>
        <DialogDescription>مبالغ به ریال است. برای مشاهده محاسبات، ردیف خدمت را باز کنید.</DialogDescription>
      </DialogHeader>
      {error ? <p role="alert">{error} <Button onClick={reload}>تلاش مجدد</Button></p> : !bill ?
        <p role="status">در حال دریافت قبض…</p> : <>
          <BillOverview bill={bill} />
          <Cancellation bill={bill} />
          <PrintableBill bill={bill} company={data.company} />
          <Deposits receipts={receipts} billId={id} />
          {canPay && balance(bill) > 0 && <Button onClick={() => { close(); pay(bill); }}>پرداخت قبض</Button>}
        </>}
    </DialogContent>
  </Dialog>;
}

export default function MyBills({ data, pay }) {
  const search = new URLSearchParams(useSearch());
  const [id, setId] = useState(() => data.bills.find(b => b._id === search.get('bill'))?._id);
  const [openOnly, setOpenOnly] = useState(search.get('open') === '1');
  const { receipts, accounts, canSelectAccount } = data;
  const bills = openOnly ? data.bills.filter(b => balance(b) > 0) : data.bills;
  const canPay = canSelectAccount && accounts.length > 0;
  return <>
    <section className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-bold"><ReceiptText size={18} />قبوض من ({fmt(bills.length)})</h2>
        <label><input type="checkbox" checked={openOnly} onChange={e => setOpenOnly(e.target.checked)} /> فقط قبوض دارای بدهی</label>
        <span className="text-xs text-muted-foreground">مبالغ به ریال</span>
      </div>
      {!bills.length ? <p className="rounded-xl border border-dashed p-6 text-center">{openOnly ? 'قبض پرداخت‌نشده ندارید.' : 'قبضی برای شما صادر نشده است.'}</p> :
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-right tabular-nums max-lg:block lg:whitespace-nowrap lg:[&_td]:p-3 [&_th]:p-3">
            <thead className="bg-muted text-xs text-muted-foreground max-lg:sr-only"><tr>
              {['شماره قبض و خدمات', 'صدور / سررسید', 'مبلغ کل', 'پرداخت‌شده', 'مانده', 'وضعیت', 'عملیات'].map(title =>
                <th scope="col" key={title}>{title}</th>)}
            </tr></thead>
            <tbody className="divide-y max-lg:block">{bills.map(b => {
              const due = balance(b);
              return <tr key={b._id} className="hover:bg-muted/30 max-lg:grid max-lg:grid-cols-2 max-lg:items-center max-lg:gap-3 max-lg:p-3">
                <td className="min-w-0 break-words"><strong><bdi>{b.number}</bdi></strong>
                  <p className="mt-1 max-w-56 whitespace-normal text-xs text-muted-foreground">
                    {[...new Set(b.lines.map(l => l.serviceTitle))].join('، ')}
                  </p>
                </td>
                <td className="max-lg:col-span-2 max-lg:flex max-lg:flex-wrap max-lg:justify-between max-lg:gap-1 max-lg:text-xs">
                  <span><span className="lg:hidden">صدور </span><bdi>{b.issuedOn}</bdi></span><br className="max-lg:hidden" />
                  <span className="text-muted-foreground"><span className="lg:hidden">سررسید </span><bdi>{b.dueOn}</bdi></span>
                </td>
                <td className="break-all"><span className="block text-xs text-muted-foreground lg:hidden">مبلغ کل</span>{fmt(b.total)}</td>
                <td className="break-all text-emerald-700 dark:text-emerald-300"><span className="block text-xs lg:hidden">پرداخت‌شده</span>{fmt(b.paid)}</td>
                <td className="max-lg:col-span-2 max-lg:flex max-lg:justify-between max-lg:rounded-lg max-lg:bg-muted/60 max-lg:p-2">
                  <span className="lg:hidden">مانده</span>
                  <span className={due > 0 ? 'font-bold text-destructive' : ''}>{due < 0 && 'بستانکار '}{fmt(Math.abs(due))}</span>
                </td>
                <td className="max-lg:col-start-2 max-lg:row-start-1 max-lg:justify-self-end"><Status code={b.status} /></td>
                <td className="max-lg:col-span-2"><div className="flex gap-2 max-lg:[&>button]:flex-1">
                  <Button size="sm" variant="outline" onClick={() => setId(b._id)}>جزئیات</Button>
                  <Button size="sm" disabled={!canPay || due <= 0} onClick={() => pay(b)}>پرداخت</Button>
                </div></td>
              </tr>;
            })}</tbody>
          </table>
        </div>}
      {bills.some(b => balance(b) > 0) && <p className="text-xs leading-6 text-muted-foreground">
        {!canSelectAccount ? 'برای ارسال رسید به مجوز مشاهده حساب‌های شرکت نیاز دارید.' :
          !accounts.length ? 'حساب فعالی برای واریز تعریف نشده است.' :
          'واریزی‌ها پس از تأیید و تخصیص به خدمات از مانده قبض کسر می‌شوند.'}
      </p>}
    </section>
    <Deposits receipts={receipts} />
    {id && <MyBillDetails id={id} close={() => setId(null)} receipts={receipts} pay={pay} canPay={canPay} />}
  </>;
}
