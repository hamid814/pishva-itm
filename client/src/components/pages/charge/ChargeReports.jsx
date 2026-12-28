import { useState } from 'react';
import { Link } from 'wouter';
import moment from 'moment-jalaali';
import { useStore } from '@/store/store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import BillBatches from '../billing/BillBatches';
import { WaterDate } from '../water/WaterDate';
import { selectClass } from '../water/water';
import { Loading, Pages } from './Shared';
import { useData } from './hooks';
import { canIssue, fmt } from './charge';

const labels = { bills:'قبض', contracts:'قرارداد', fixed:'ثابت', variable:'متغیر', gross:'ناخالص',
  discount:'تخفیف', net:'خالص', paid:'وصول', balance:'مانده', overdue:'سررسیدگذشته', percent:'درصد وصول' };
const tabs = { financial:'عملکرد مالی', coverage:'پوشش قراردادها', batches:'صدور گروهی' };
const initial = () => {
  const year = moment().format('jYYYY');
  return { start:year+'-01-01', end:moment(year+'-01-01','jYYYY-jMM-jDD').endOf('jYear').format('jYYYY-jMM-jDD'), page:1 };
};

export default function ChargeReports() {
  const permissions = useStore(s => s.user?.permissions);
  const [tab, select] = useState('financial');
  if (!permissions?.includes('bills.read')) return <p role="alert">مجوز مشاهدهٔ گزارش شارژ ندارید.</p>;
  return <div dir="rtl" className="mx-auto min-w-0 max-w-6xl space-y-4 text-sm">
    <h1 className="text-xl font-bold">داشبورد شارژ</h1>
    <nav className="flex flex-wrap gap-2">{Object.entries(tabs).map(([id,title]) =>
      <Button key={id} variant={id === tab ? 'default' : 'outline'} onClick={() => select(id)}>{title}</Button>)}</nav>
    {tab === 'batches' ? <BillBatches reports /> : <Report key={tab} tab={tab} issue={canIssue(permissions)} />}
  </div>;
}

function Report({ tab, issue }) {
  const [form,set] = useState(initial);
  const [filters,apply] = useState(form);
  const query = useData('/charge/reports/'+tab+'?'+new URLSearchParams(filters));
  const data = query.data;
  const change = key => value => set(prev => ({ ...prev, [key]:value }));
  const financial = tab === 'financial';
  function options(key,title,choices) {
    return <label>{title}<select className={selectClass+' w-full'} value={form[key] || ''} onChange={e=>change(key)(e.target.value)}>
      {Object.entries(choices).map(([id,text])=><option key={id} value={id}>{text}</option>)}</select></label>;
  }
  return <>
    <form className="grid items-end gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4"
      onSubmit={e=>{ e.preventDefault(); apply({...form,page:1}); }}>
      <WaterDate required title="از تاریخ" value={form.start} change={change('start')} />
      <WaterDate required title="تا تاریخ" value={form.end} change={change('end')} />
      <label>شماره قرارداد<Input inputMode="numeric" onChange={e=>change('contract')(e.target.value)} /></label>
      <label>نام مالک<Input onChange={e=>change('owner')(e.target.value.trim())} /></label>
      {financial && <>
        {options('basis','مبنای تاریخ',{'':'دوره شارژ',issued:'تاریخ صدور',received:'تاریخ دریافت'})}
        {options('kind','نوع ردیف',{'':'همه',fixed:'ثابت',variable:'متغیر'})}
        {options('status','وضعیت قبض',{'':'همه قطعی‌ها',issued:'پرداخت نشده',partial:'پرداخت ناقص',paid:'تسویه',overdue:'سررسیدگذشته'})}
        <label>شناسه عملیات گروهی<Input dir="ltr" onChange={e=>change('batch')(e.target.value.trim())} /></label>
      </>}
      <Button type="submit">نمایش گزارش</Button>
    </form>
    {!data ? <Loading request={query} /> : <>
      {financial ? <Finance data={data} received={filters.basis === 'received'} /> :
        data.rows.map(row=><Coverage key={row.id} row={row} issue={issue} />)}
      {!data.total && <p className="rounded-xl border p-6 text-center">نتیجه‌ای برای این فیلترها پیدا نشد.</p>}
      <Pages page={data.page} pages={data.pages} change={page=>apply({...filters,page})} />
    </>}
  </>;
}

function Coverage({ row, issue }) {
  return <section className="space-y-3 rounded-xl border bg-card p-4">
    <h2 className="font-bold">قرارداد {fmt(row.number)} · {row.warning ||
      fmt(row.covered)+' از '+fmt(row.days)+' روز مشمول · '+fmt(row.percent)+'٪ پوشش'}</h2>
    <progress className="w-full accent-primary" max="100" value={row.percent || 0} />
    {row.parts.map(p=><div key={p.start} className="flex flex-wrap items-center gap-3 border-t pt-2">
      <bdi>{p.start}</bdi> تا <bdi>{p.end}</bdi><span>{p.owner || 'مالک نامشخص'}</span>
      <strong>{p.bill ? 'قبض '+p.bill : 'صادرنشده'}</strong>
      {p.missingTariff && <span className="text-destructive">شکاف تعرفه</span>}
      {p.mismatch && <span className="text-destructive">مالک قبض نیاز به بررسی دارد</span>}
      {issue && !p.bill && !p.missingOwner && !p.missingTariff &&
        <Link className="mr-auto text-primary underline" href={'/charge/billing?'+new URLSearchParams({
          contract:row.number,start:p.start,end:p.end})}>پیش‌نمایش صدور</Link>}
    </div>)}
  </section>;
}

function Finance({ data, received }) {
  const keys = Object.keys(data.summary);
  return <>
    <p className="text-muted-foreground">{received ? 'فقط تخصیص‌های تأییدشده در تاریخ دریافت نمایش داده می‌شوند.' :
      'مبالغ به ریال و وصول تا امروز است. در گزارش دورهٔ شارژ، سهم بازهٔ ناقص بر اساس روزهای ردیف محاسبه می‌شود.'}</p>
    <section className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-6">
      {keys.map(k=><div key={k} className="rounded-xl border bg-card p-3">{labels[k]}
        <strong className="mt-1 block text-lg">{fmt(data.summary[k])}{k==='percent' && '٪'}</strong></div>)}
    </section>
    {!!data.total && <div className="space-y-4 [&_td]:p-3 [&_th]:p-3 [&_tr]:border-b">
      <h2 className="font-bold">مقایسه سالانه</h2>
      <div className="overflow-auto rounded-xl border bg-card"><table className="w-full whitespace-nowrap text-right">
        <thead><tr><th>سال</th>{keys.map(k=><th key={k}>{labels[k]}</th>)}</tr></thead>
        <tbody>{data.annual.map(r=><tr key={r.year}><td>{r.year}</td>{keys.map(k=><td key={k}>{fmt(r[k])}</td>)}</tr>)}</tbody>
      </table></div>
      <h2 className="font-bold">جزئیات ردیف‌ها · {fmt(data.total)}</h2>
      <div className="overflow-auto rounded-xl border bg-card"><table className="w-full whitespace-nowrap text-right">
        <thead><tr>{['قبض','قرارداد','مالک قبض','نوع','دوره','صدور',...(received?['دریافت']:['سررسید','تخفیف','خالص']),
          'وصول',...(!received?['مانده','سررسیدگذشته']:[]),'عملیات گروهی'].map(k=><th key={k}>{k}</th>)}</tr></thead>
        <tbody>{data.rows.map((r,i)=><tr key={i}>
          <td>{r.number}{r.pending && <p role="alert">مغایرت تخصیص</p>}</td><td>{fmt(r.contract)}</td>
          <td>{r.owner} · {r.former?'قبلی':'فعلی'}</td><td>{r.kind==='charge-fixed'?'ثابت':'متغیر'}</td>
          <td><bdi>{r.start}</bdi> تا <bdi>{r.end}</bdi></td><td>{r.issued}</td>
          {received ? <td>{r.received}</td> : <><td>{r.due}</td><td>{fmt(r.discount)}</td><td>{fmt(r.net)}</td></>}
          <td>{fmt(r.paid)}</td>{!received && <><td>{fmt(r.balance)}</td><td>{fmt(r.overdue)}</td></>}
          <td>{r.batch && <Link className="text-primary underline" href={'/bill-batches/'+r.batch}>{r.batch}</Link>}</td>
        </tr>)}</tbody>
      </table></div>
    </div>}
  </>;
}
