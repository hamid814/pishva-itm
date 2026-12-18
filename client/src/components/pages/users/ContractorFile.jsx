import { useState } from 'react';
import { createPortal } from 'react-dom';
import './contractorPrint.css';
import { Link } from 'wouter';
import api from '@/lib/api';
import { Button } from '@/components/ui/button';
import { WaterDate } from '../water/WaterDate';
import { useRequest, types, statuses, selectClass } from '../water/water';
import { report } from './fileReport';

const load = (path, signal) => api(path, { signal, cache: 'no-store' });
const fmt = n => n?.toLocaleString('fa-IR') ?? '—';
const latin = s => s.replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c));

export default function ContractorFile({ params, personal = false, canSeeAccounts, directory }) {
  const path = personal ? '/contractors/me/file' : '/users/' + params.id + '/file';
  const { data, error, reload } = useRequest(load, path);
  if (error) return <p role="alert">{error} <Button onClick={reload}>تلاش مجدد</Button></p>;
  return data ? <FileView key={path} data={data} personal={personal} canSeeAccounts={canSeeAccounts} directory={directory} /> : <p>در حال دریافت پرونده…</p>;
}

function download(title, rows) {
  const csv = rows.map(row => row.map(v => {
    const s = String(v ?? '');
    return '"' + (typeof v === 'string' && /^\s*[=+@-]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"';
  }).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  a.download = title + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function Table({ title, table, preview, reportHeader, billLinks }) {
  const [head, rows] = table;
  const contents = <>
    <thead className="bg-muted"><tr>{head.map(h => <th className="p-3" key={h}>{h}</th>)}</tr></thead>
    <tbody>{(preview ? rows.slice(0, 4) : rows).map((row, i) =>
      <tr className="border-t" key={i}>{row.map((v,j) => <td className="p-3" key={j}>
        {j === 0 && billLinks?.has(v) ?
          <Link className="text-primary underline print:text-black print:no-underline" href={'/my-receipts?bill=' + billLinks.get(v)}><bdi>{v}</bdi></Link>
          : head[j] === 'شرح' ? <>{v.split(' ')[0]} <bdi dir="ltr">{v.slice(v.indexOf(' ') + 1)}</bdi></> : <bdi>{fmt(v)}</bdi>}
      </td>)}</tr>)}</tbody>
  </>;
  return <section className="min-w-0 rounded-xl border bg-card">
    {reportHeader && createPortal(<article dir="rtl" className={'contractor-print' + (head.length > 6 ? ' wide' : '')}>
      <h1>{title}</h1>
      {reportHeader}
      <table>{contents}</table>
      {!rows.length && <p>موردی پیدا نشد.</p>}
    </article>, document.body)}
    <div className="flex flex-wrap gap-2 items-center justify-between p-4">
      <h2 className="font-bold">{title}</h2>
      {!preview && !!rows.length && <div className="flex gap-2 print:hidden">
        <Button variant="outline" onClick={() => download(title, [head, ...rows])}>خروجی CSV</Button>
        <Button variant="outline" onClick={() => window.print()}>چاپ</Button>
      </div>}
    </div>
    <div className="overflow-x-auto print:overflow-visible">
      <table className="w-full whitespace-nowrap text-right text-sm print:whitespace-normal print:text-xs">
        {contents}
      </table>
    </div>
    {!rows.length && <p className="p-5 text-center text-muted-foreground">موردی پیدا نشد.</p>}
  </section>;
}

function Trend({ title, rows }) {
  const months = new Map();
  for (const row of rows) months.set(row[0].slice(0,7), row[1]);
  const points = [...months].sort(([a],[b]) => a.localeCompare(b)).slice(-6);
  const max = Math.max(1, ...points.map(([,n]) => Math.abs(n)));
  return <section className="rounded-xl border p-4 space-y-3">
    <h2 className="font-bold">{title}</h2>
    {!points.length && <p>داده‌ای ثبت نشده است.</p>}
    {points.map(([month,n]) => <div key={month} className="flex items-center gap-3 text-xs">
      <bdi>{month}</bdi><div className="flex-1 rounded bg-muted"><div className="h-2 rounded bg-primary" style={{width: Math.abs(n)*100/max+'%'}} /></div>
      <bdi>{fmt(n)}</bdi>
    </div>)}
  </section>;
}

function FileView({ data, personal, canSeeAccounts, directory }) {
  const [tab, show] = useState('');
  const [contract, setContract] = useState('');
  const [branch, setBranch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const { owner, subscriptions, bills } = data;
  const billLinks = personal ? new Map(bills.map(b => [b.number, b._id])) : null;
  const r = report(data, contract, branch, latin(from), latin(to));
  const ref = ['قبض','قرارداد','کنتور / مسیر'];
  const tables = {
    'قراردادها': [['شماره','شروع','فعالیت','مساحت (متر مربع)','پلاک','نشانی'],
      r.contracts.map(c => [String(c.contractNumber),c.contractStartDate,c.businessType,c.area,c.plateNumber,c.address])],
    ...(subscriptions && { 'انشعابات': [['کنتور / مسیر','قرارداد','خیابان','نوع','وضعیت کنتور','آخرین عدد'],
      r.subscriptions.map(s => [r.meter(s),r.numbers(s.contracts),s.street?.name,types[s.meterType],statuses[s.latestMeterStatus],s.latestReading])] }),
    ...(bills && {
      'قبوض': [['شماره','صدور','سررسید','وضعیت قبض','مبلغ','پرداخت','مانده'],r.bills],
      'مصرف آب': [[...ref,'شروع','پایان','مبنای محاسبه','متر مکعب'],r.water],
      'پرداخت‌ها': [['دریافت','پیگیری','قبض اولیه','روش','وضعیت','کل پرداخت','تخصیص در انتخاب فعلی'],r.payments],
      'ریز بدهی': [[...ref,'خدمت','شروع','پایان','سررسید','وضعیت','مبلغ','پرداخت','مانده'],r.debtRows],
      'گردش حساب': [['تاریخ','شرح','بدهکار','بستانکار','مانده تجمعی'],r.ledger],
    }),
  };
  const cards = [['قراردادها',r.contracts.length], ...(subscriptions ? [['انشعابات',r.subscriptions.length]] : []),
    ...(bills ? [['مصرف آب',r.volume,'مصرف صورتحساب‌شده (متر مکعب)'],['قبوض',r.total,'جمع قبوض معتبر'],
      ['پرداخت‌ها',r.paid,'پرداخت تخصیص‌یافته به قبوض'],['ریز بدهی',r.debt,'مانده قبوض']] : [])];
  const volumes = new Map();
  for (const row of r.water) {
    const month = row[4].slice(0,7);
    volumes.set(month, (volumes.get(month) || 0) + row.at(-1));
  }
  if (personal) {
    cards.push(['ریز بدهی', r.overdue, 'بدهی سررسیدگذشته']);
    const latest = [...volumes.keys()].sort().at(-1);
    if (latest) cards.push(['مصرف آب', volumes.get(latest), 'مصرف دوره‌های منتهی به ' + latest + ' (متر مکعب)']);
    if (!contract && !branch && !from && !to) {
      cards.push(['گردش حساب', data.payments.reduce((sum, p) => sum + p.unallocated, 0), 'اعتبار تخصیص‌نیافته']);
    }
  }
  return <div dir="rtl" className="min-w-0 space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>{!personal && <Link href={directory ? '/contracts/files' : '/users'} className="text-sm text-primary print:hidden">
        {directory ? 'بازگشت به فهرست طرف‌های قرارداد' : 'کاربران / طرف قرارداد'}
      </Link>}
        <h1 className="my-2 text-xl font-bold">{personal ? 'داشبورد' : 'پرونده'} {owner.name}</h1>
        <p className="text-sm">تلفن <bdi>{owner.phoneNumber}</bdi> · کد یا شناسه ملی {owner.nationalId || '—'}</p>
      </div>
      {!tab && <Button variant="outline" className="print:hidden" onClick={() => window.print()}>چاپ</Button>}
    </header>
    {personal && <div className="flex flex-wrap gap-3 text-sm print:hidden">
      <Link className="rounded-lg bg-primary px-4 py-2 text-primary-foreground" href="/my-receipts?open=1">قبوض پرداخت‌نشده و ثبت رسید</Link>
      <Link className="rounded-lg border px-4 py-2" href="/my-receipts">همه قبوض و رسیدهای من</Link>
      {canSeeAccounts && <Link className="rounded-lg border px-4 py-2" href="/settings?section=company">حساب‌های شرکت</Link>}
      <Button variant="outline" onClick={() => show('گردش حساب')}>گردش حساب</Button>
    </div>}
    <div className="grid items-end gap-3 rounded-xl border p-4 text-sm sm:grid-cols-2 lg:grid-cols-5">
      <label>قرارداد<select className={selectClass} value={contract} onChange={e => {setContract(e.target.value); setBranch('');}}>
        <option value="">همه قراردادها</option>{data.contracts.map(c => <option key={c._id} value={c._id}>{c.contractNumber}</option>)}
      </select></label>
      {subscriptions && <label>انشعاب<select className={selectClass} value={branch} onChange={e => setBranch(e.target.value)}>
        <option value="">همه انشعابات</option>{subscriptions.filter(s => !contract || s.contracts.includes(contract)).map(s =>
          <option key={s._id} value={s._id}>{r.meter(s)} · {r.numbers(s.contracts)}</option>)}
      </select></label>}
      {bills && <><WaterDate title="از تاریخ" value={from} change={setFrom}/><WaterDate title="تا تاریخ" value={to} change={setTo}/></>}
      <Button variant="outline" className="print:hidden" onClick={() => {setContract(''); setBranch(''); setFrom(''); setTo('');}}>پاک کردن فیلترها</Button>
    </div>
    {to && latin(from) > latin(to) ? <p role="alert">تاریخ پایان قبل از شروع است.</p> : <>
      {bills && <p className="text-sm text-muted-foreground">مبالغ به ریال و بر اساس تاریخ صدور قبض هستند. پرداخت‌ها بر اساس تاریخ دریافت نمایش داده می‌شوند. ردیف مشترک برای هر قرارداد به‌طور کامل نمایش داده می‌شود.</p>}
      {tab === 'گردش حساب' && <p className="text-sm">{contract || branch
        ? 'با فیلتر قرارداد یا انشعاب، فقط سهم تخصیص‌یافته از پرداخت‌های تأییدشده در گردش حساب ثبت می‌شود.'
        : 'گردش حساب شامل پرداخت‌های تأییدشده پس از کسر چک‌های برگشتی است. مبالغ تخصیص‌نیافته هم از مانده حساب کم می‌شوند و هنوز در مانده قبوض اثر ندارند.'}</p>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {cards.map(([key,n,label]) => <button key={label || key} onClick={() => show(key)}
          className="rounded-xl border bg-card p-4 text-right hover:border-primary">
          <span className="text-sm text-muted-foreground">{label || key}</span>
          <strong className={key === 'ریز بدهی' && n > 0 ? 'block text-xl text-destructive' : 'block text-xl'}>{fmt(n)}</strong>
        </button>)}
      </div>
      {bills && <p className="text-sm">سررسید گذشته <b>{fmt(r.overdue)}</b> · سررسید امروز و آینده <b>{fmt(r.debt-r.overdue)}</b></p>}
      <nav className="flex flex-wrap gap-2 print:hidden">{['', ...Object.keys(tables)].map(key =>
        <Button key={key} variant={tab === key ? 'default' : 'outline'} onClick={() => show(key)}>{key || 'بررسی اجمالی'}</Button>)}</nav>
      {tab ? <Table title={tab} table={tables[tab]} billLinks={['قبوض','مصرف آب','ریز بدهی'].includes(tab) && personal ? billLinks : null} reportHeader={<>
        <p><strong>{owner.name}</strong> · تاریخ گزارش <bdi>{data.today}</bdi> · {fmt(tables[tab][1].length)} ردیف</p>
        <p>{contract && <>قرارداد {r.contracts[0]?.contractNumber} · </>}
          {branch && <>انشعاب {r.meter(r.subscriptions[0])} · </>}
          {!['قراردادها','انشعابات'].includes(tab) && <>
            از {from || 'ابتدا'} تا {to || 'امروز'} · {tab === 'مصرف آب' ? 'بر اساس تاریخ صدور قبض' : 'مبالغ به ریال'}
          </>}
        </p>
      </>}/> : bills ? <>
        <div className="grid gap-4 md:grid-cols-2">
          <Trend title="مصرف به ماه پایان دوره (متر مکعب)" rows={[...volumes]}/>
          <Trend title="مانده در پایان ماه‌های دارای گردش" rows={r.ledger.map(row => [row[0], row.at(-1)])}/>
        </div>
        {['قبوض','پرداخت‌ها'].map(key => <Table key={key} title={'آخرین ' + key} table={tables[key]} billLinks={key === 'قبوض' ? billLinks : null} preview/>)}
      </> : <Table title="قراردادها" table={tables['قراردادها']}/>}
    </>}
  </div>;
}
