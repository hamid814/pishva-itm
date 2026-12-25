import ManualInvoice from './ManualInvoice';
import { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { ReceiptText, RefreshCw, Search, Plus, ChevronLeft, ChevronRight } from 'lucide-react';
import { useStore } from '@/store/store';
import api from '@/lib/api';
import { taxAccess, taxTabs, taxError } from '@/lib/taxAccess';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useRequest } from './water/water';
import TaxDocuments from './TaxDocuments';
import { TaxSettings } from './SystemSettings';
import TaxBatch from './TaxBatch';

const load = (url, signal) => api(url, { signal, cache:'no-store' });
const fmt = value => value.toLocaleString('fa-IR');
const labels = { draft:'پیش‌نویس', numbered:'شماره‌گذاری شده', pending:'در انتظار', accepted:'پذیرفته‌شده', rejected:'رد شده',
  unknown:'نامشخص', sepidar:'ارسال از سپیدار', cancelled:'قبض نامعتبر' };
const colors = { draft:'bg-sky-500', numbered:'bg-indigo-500', pending:'bg-amber-500', accepted:'bg-emerald-500',
  rejected:'bg-rose-500', unknown:'bg-orange-500', sepidar:'bg-violet-500', cancelled:'bg-slate-400' };
const empty = { q:'', from:'', to:'', status:'' };

function Problem({ error, reload }) {
  return <div role="alert" className="space-y-2 rounded-xl border p-4">
    <p>{error}</p><Button variant="outline" onClick={reload}>تلاش مجدد</Button>
  </div>;
}

export default function Moadian() {
  const [path] = useLocation();
  const user = useStore(s => s.user);
  const access = taxAccess(user);
  const tabs = taxTabs(access);
  const tab = tabs.find(([,href]) => href === path);
  if (!tab) return <p role="alert">به این بخش از سامانه مؤدیان دسترسی ندارید.</p>;
  return <Workspace key={path} access={access} tabs={tabs} path={path} />;
}

function Workspace({ access, tabs, path }) {
  const { data, error, reload } = useRequest(load, '/tax-workspace');
  const section = path.split('/')[2] || 'dashboard';
  return <div dir="rtl" className="mx-auto max-w-7xl space-y-5 text-sm">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <span className="rounded-xl bg-teal-500/10 p-3 text-teal-700 dark:text-teal-300"><ReceiptText /></span>
        <div><h1 className="text-xl font-bold">سامانه مؤدیان</h1>
          <p className="mt-1 text-xs text-muted-foreground">{data?.name} {data?.memoryId && <>· حافظه <bdi>{data.memoryId}</bdi></>}</p>
        </div>
      </div>
      <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-xs">ارسال واقعی فقط با تأیید سوپریوزر پس از شماره‌گذاری</span>
    </header>
    <nav aria-label="بخش‌های مؤدیان" className="flex flex-wrap gap-1 border-b">
      {tabs.map(([title,href]) => <Link key={href} href={href} aria-current={path === href ? 'page' : undefined}
        className={'border-b-2 px-3 py-2.5 ' + (path===href ? 'border-teal-600 font-bold text-teal-700 dark:text-teal-300' : 'border-transparent text-muted-foreground hover:bg-muted')}>{title}</Link>)}
    </nav>
    {error ? <Problem error={error} reload={reload} /> : !data ? <p>در حال دریافت اطلاعات شرکت…</p> :
      !data.companyId ? <section className="rounded-xl border bg-card p-5">
        <p>برای شروع، سوپریوزر باید شناسه ملی ۱۱ رقمی شرکت را ذخیره کند.</p>
        {access.admin && <Link href="/system-settings" className="text-primary underline">تنظیمات شرکت</Link>}
      </section> : section === 'settings' ? <TaxSettings /> :
      section === 'products' ? <TaxDocuments companyId={data.companyId} products access={access} /> :
      <Documents section={section} company={data} access={access} />}
  </div>;
}

function Summary({ data }) {
  const counts = Object.fromEntries(data.stats.map(x => [x._id,x.count]));
  const valid = data.stats.filter(x => x._id !== 'cancelled');
  const total = field => valid.reduce((n,x) => n + BigInt(x[field]),0n);
  return <div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {[['کل اسناد', data.total],['مبلغ اسناد · ریال', total('amount')],['مالیات · ریال', total('tax')],
        ['رد شده یا نامشخص', (counts.rejected || 0) + (counts.unknown || 0)]].map(([label,value]) =>
        <div key={label} className="rounded-xl border bg-card p-4">
          <div className="text-muted-foreground">{label}</div><strong className="mt-3 block break-words text-xl tabular-nums">{fmt(value)}</strong>
        </div>)}
    </div>
    <section className="space-y-4 rounded-xl border bg-card p-4">
      <h2 className="font-bold">وضعیت صورتحساب‌ها</h2>
      {data.total > 0 && <div aria-hidden className="flex h-2.5 overflow-hidden rounded-full bg-muted">
        {Object.keys(labels).map(key => <span key={key} className={colors[key]} style={{ width: ((counts[key] || 0) * 100 / data.total) + '%' }} />)}
      </div>}
      <div className="flex flex-wrap gap-x-5 gap-y-3">
        {Object.entries(labels).map(([key,title]) => <span key={key} className="flex items-center gap-2">
          <span className={'size-2 rounded-full ' + colors[key]} />{title}<b>{fmt(counts[key] || 0)}</b></span>)}
      </div>
      <p className="text-xs leading-6 text-muted-foreground">مبالغ شامل پیش‌نویس‌هاست و اسناد با وضعیت «قبض نامعتبر» را شامل نمی‌شود. ارسال از سپیدار بر اساس اعلام کاربر است.</p>
    </section>
  </div>;
}

function Documents({ section, company, access }) {
  const home = section === 'dashboard', queue = section === 'queue', history = section === 'history';
  const [filters, setFilters] = useState(empty);
  const [page, setPage] = useState(1);
  
  const [detail, open] = useState(null);
  const [selection, select] = useState([]);
  const [running, setRunning] = useState(false);
  const url = '/tax-documents/' + company.companyId;
  const query = new URLSearchParams({ ...filters, page, status:queue ? 'draft' : filters.status, history:history?'1':'0' });
  const {data,error,reload} = useRequest(load,url + '/list?' + query);
  const rows = home ? data?.rows.slice(0,5) : data?.rows;
  const pages = Math.ceil((data?.total || 0)/20);
  const all = rows?.length && rows.every(r => selection.some(x=>x._id===r._id));
  function apply(values) { setFilters(values); setPage(1); select([]); }
  if (detail !== null) return <div className="space-y-3">
    <Button variant="outline" onClick={() => { open(null); select([]); reload(); }}><ChevronRight />بازگشت به فهرست</Button>
    {detail === 'manual' && access.create ?
      <ManualInvoice companyId={company.companyId} saved={open}/> :
      <TaxDocuments companyId={company.companyId} access={access} initial={detail}/>} 
  </div>;
  return <div className="space-y-4">
    {home && data && <Summary data={data} />}
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-bold">{home ? 'تازه‌ترین صورتحساب‌ها' : queue ? 'کارتابل ارسال آزمایشی' :
        history ? 'آخرین وضعیت ارسال هر سند' : 'فهرست صورتحساب‌ها'}</h2>
      <div className="flex flex-wrap items-center gap-2">
        {home && <Link className="text-primary underline" href="/moadian/invoices">همه اسناد</Link>}
        <Button variant="outline" aria-label="تازه‌سازی" disabled={running} onClick={() => {select([]);reload();}}><RefreshCw /></Button>
        {section==='invoices' && access.create && <><Button variant="outline" onClick={() => open('')}>از روی قبض</Button>
          <Button onClick={() => open('manual')}><Plus />صورتحساب مستقل</Button></>}
      </div>
    </div>
    {queue && <p className="text-muted-foreground">فقط اسناد مستقل و پیش‌نویس‌های دارای قبض معتبر که سابقه ارسال ندارند نمایش داده می‌شوند. انتخاب‌ها هنگام تغییر صفحه حفظ می‌شوند.</p>}
    {!home && <form key={JSON.stringify(filters)} onSubmit={e=>{ e.preventDefault(); apply({...empty,...Object.fromEntries(new FormData(e.currentTarget))}); }}>
      <fieldset disabled={running} className="grid items-end gap-3 rounded-xl border bg-card p-3 sm:grid-cols-2 xl:grid-cols-6">
        <label className="sm:col-span-2">جستجو<Input defaultValue={filters.q} name="q" maxLength={100} placeholder="خریدار، شماره سند، پیگیری یا کد خطا" /></label>
        {!queue && <label>وضعیت<select defaultValue={filters.status} name="status" className="block h-9 w-full rounded-md border bg-background px-2">
          <option value="">همه وضعیت‌ها</option>{Object.entries(labels).filter(([k])=>!history || ['pending','accepted','rejected','unknown'].includes(k))
            .map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>}
        {['from','to'].map((k,i)=><label key={k}>{i?'تا تاریخ سند':'از تاریخ سند'}<Input dir="ltr" name={k} defaultValue={filters[k]} placeholder="۱۴۰۵/۰۱/۰۱" maxLength={10} /></label>)}
        <div className="flex gap-1"><Button type="submit" aria-label="جستجو"><Search /></Button>
          <Button type="button" variant="outline" onClick={e=>{ e.currentTarget.form?.reset(); apply(empty); }}>پاک کردن</Button></div>
      </fieldset>
    </form>}
    {queue && selection.length > 0 && <TaxBatch selected={selection} company={company} setRunning={setRunning} clear={()=>select([])} />}
    {error ? <Problem error={error} reload={reload}/> : !data ? <p role="status">در حال دریافت اسناد…</p> :
      <section className="overflow-hidden rounded-xl border bg-card">
        <div className="overflow-x-auto"><table className="w-full whitespace-nowrap text-right [&_td]:px-4 [&_td]:py-3 [&_th]:p-4">
          <thead className="bg-muted/60 text-xs text-muted-foreground"><tr>
            {queue && <th><input type="checkbox" aria-label="انتخاب صفحه" disabled={running || !rows.length}
              checked={!!all} onChange={()=>select(old=>[...old.filter(x=>!rows.some(r=>r._id===x._id)),...(all?[]:rows)])}/></th>}
            <th>شماره سند</th><th>خریدار</th><th>تاریخ سند</th><th>مبلغ (ریال)</th><th>وضعیت</th>
            {history && <><th>آخرین رویداد</th><th>شماره پیگیری</th></>}<th>عملیات</th>
          </tr></thead>
          <tbody>{rows.map(row=><tr key={row._id} className="border-t hover:bg-muted/40">
            {queue && <td><input aria-label={'انتخاب ' + row.number} type="checkbox" disabled={running}
              checked={selection.some(x=>x._id===row._id)} onChange={e=>select(e.target.checked?[...selection,row]:selection.filter(x=>x._id!==row._id))}/></td>}
            <td><bdi>{row.number}</bdi>{row.allocation?.taxid && <code dir="ltr" className="block text-xs">{row.allocation.taxid}</code>}{row.source==='manual' && <span className="mr-2 text-xs text-teal-700 dark:text-teal-300">مستقل</span>}</td><td>{row.buyer}</td><td><bdi>{row.issuedOn}</bdi></td><td>{fmt(row.total)}</td>
            <td><span className={'ml-2 inline-block size-2 rounded-full '+colors[row.state]} />{labels[row.state]}
              {row.attempt?.errorCode && <p className="max-w-60 whitespace-normal text-xs leading-5 text-destructive">{row.attempt.errorCode} · {taxError(row.attempt.errorCode)}</p>}</td>
            {history && <><td>{new Date(row.attempt.updatedAt).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'})}</td><td><bdi>{row.attempt.reference || '—'}</bdi></td></>}
            <td><Button disabled={running} variant="outline" onClick={()=>open(row.number)}>جزئیات</Button></td>
          </tr>)}</tbody>
        </table></div>
        {!rows.length && <p className="p-8 text-center text-muted-foreground">{history?'سابقه ارسالی با این شرایط ثبت نشده است.':'صورتحسابی با این شرایط پیدا نشد.'}</p>}
        {!home && <footer className="flex flex-wrap items-center justify-between gap-2 border-t p-3">
          <span>{fmt(data.total)} سند {pages>0 && '· صفحه '+fmt(page)+' از '+fmt(pages)}</span>
          <div className="flex gap-2"><Button variant="outline" disabled={running || page<=1} onClick={()=>setPage(page-1)}><ChevronRight/>قبلی</Button>
            <Button variant="outline" disabled={running || page>=pages} onClick={()=>setPage(page+1)}>بعدی<ChevronLeft/></Button></div>
        </footer>}
      </section>}
  </div>;
}
