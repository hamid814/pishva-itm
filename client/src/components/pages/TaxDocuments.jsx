import TaxUnitPicker from './TaxUnitPicker';
import { taxError } from '@/lib/taxAccess';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import api from '@/lib/api';
import { useRequest } from './water/water';

const money = v => v.toLocaleString('fa-IR');
function InvoiceTime({ ms }) {
  if (!Number.isFinite(ms)) return null;
  const time = new Date(ms);
  const local = time.toLocaleString('fa-IR', { timeZone: 'Asia/Tehran', dateStyle: 'medium', timeStyle: 'medium' });
  return <p>زمان پیش‌نمایش به وقت تهران {local} · <bdi dir="ltr">{time.toISOString().slice(0, 19).replace('T', ' ')} UTC</bdi></p>;
}

const statuses = { pending: 'در انتظار', accepted: 'پذیرفته شده', rejected: 'رد شده', unknown: 'نامشخص' };
const load = (url, signal) => api(url, { signal, cache: 'no-store' });

export default function TaxDocuments({ companyId, access, products = false, initial = "", onChange }) {
  const url = '/tax-documents/' + companyId;
  const { data, error, reload } = useRequest(load, initial ? url + '/drafts/' + encodeURIComponent(initial) : url);
  const [service, choose] = useState('');
  const [number, setNumber] = useState('');
  const [view, show] = useState(null);
  const [message, notify] = useState('');
  const [busy, setBusy] = useState(false);
  const current = data?.products?.find(p => p.service === service);
  const shown = view ?? (initial ? data : null);
  const draft = shown?.draft;
  const chargeService = ['charge-fixed', 'charge-variable'].includes(data?.services?.find(s => s._id === service)?.code);
  const charge = draft?.lines.some(line => line.chargeExempt);
  const manual = draft?.source === 'manual';

  async function run(task) {
    notify('');
    setBusy(true);
    try { await task(); }
    catch (e) { notify(e.message); }
    finally { setBusy(false); }
  }
  function saveProduct(e) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    if (chargeService) body.chargeExempt = body.chargeExempt === 'on';
    body.active = body.active === 'on';
    run(async () => {
      await api(url + '/products/' + service, { method: 'PUT', body });
      show(null);
      notify('تنظیمات خدمت ذخیره شد. پیش‌نویس‌های قبلی بدون تغییر باقی ماندند.');
      reload();
    });
  }
  function preview(version) {
    run(async () => {
      show(null);
      const result = await api(url + '/drafts', { method: 'POST', body: { number, version, sentViaSepidar: version ? !!shown.draft.sentViaSepidar : false } });
      show(result);
      if (version) { notify('پیش‌نویس ذخیره شد. نیما ارسالی انجام نداد.'); onChange?.(); }
    });
  }
  function changeSepidar(sentViaSepidar) {
    const update = () => show({ ...shown, draft: { ...draft, sentViaSepidar } });
    if (shown.version) return update();
    run(async () => {
      await api(url + '/drafts/' + draft._id + '/sepidar', {
        method: 'PATCH', body: { sentViaSepidar },
      });
      update();
      notify('وضعیت ارسال از سپیدار ذخیره شد.');
      onChange?.();
    });
  }
  function deliver(action, taxid) {
    run(async () => {
      const endpoint = url + '/numbers/' + draft.allocation.memory + '/delivery/' + draft._id;
      try {
        const result = await api(endpoint, {method:'POST', body:{action, taxid, confirm:action==='submit'}});
        notify('نتیجه درخواست · ' + statuses[result.status]);
        show({...shown,history:[{...result,_id:result.uid,updatedAt:Date.now()}]});
      } finally {
        onChange?.();
        show(await api(url + '/drafts/' + encodeURIComponent(draft.number),{cache:'no-store'}));
      }
    });
  }
  function openBill(value) {
    run(async () => {
      show(null);
      setNumber(value);
      show(await api(url + '/drafts/' + encodeURIComponent(value.trim())));
    });
  }
  if (error) return <p role="alert">{error} <Button onClick={reload}>تلاش مجدد</Button></p>;
  if (!data) return <p>در حال دریافت فهرست خدمات…</p>;
  return <fieldset disabled={busy} className="space-y-4 rounded-xl border bg-card p-4 leading-7">
    <legend className="px-2 font-bold">{products ? 'ارتباط خدمات نیما با شناسه مالیاتی' : initial ? 'جزئیات صورتحساب' : 'ساخت پیش‌نویس'}</legend>
    {products && <>
    <p>شناسه و نرخ هر خدمت را با <a className="underline" href="https://stuffid.tax.gov.ir/" target="_blank" rel="noreferrer">مرجع کالا و خدمات</a> تطبیق دهید. ذخیره در نیما به معنی تأیید سازمان نیست.</p>
    <label className="block">خدمت نیما
      <select className="block w-full rounded-md border bg-background p-2" value={service}
        onChange={e => { choose(e.target.value); notify(''); }}>
        <option value="">انتخاب خدمت</option>
        {data.services.map(s => {
          const p = data.products.find(item => item.service === s._id);
          return <option key={s._id} value={s._id}>{s.title} ({s.unit}) · {p ? p.sstid + (p.active ? ' · فعال' : ' · غیرفعال') : 'تنظیم نشده'}</option>;
        })}
      </select>
    </label>
    {service && <form key={service + JSON.stringify(current)} onSubmit={access.products ? saveProduct : e => e.preventDefault()} className="grid gap-3 sm:grid-cols-3">
      <label>شناسه ۱۳ رقمی<Input disabled={!access.products} dir="ltr" name="sstid" required maxLength={13} inputMode="numeric" defaultValue={current?.sstid} /></label>
      <TaxUnitPicker disabled={!access.products} charge={chargeService} code={current?.mu} />
      <label>نرخ ارزش افزوده (%)<Input disabled={!access.products} dir="ltr" required name="rate" inputMode="decimal" defaultValue={current ? current.basisPoints / 100 : ''} /></label>
      <label><input type="checkbox" disabled={!access.products} name="active" defaultChecked={current?.active ?? true} /> فعال برای پیش‌نویس</label>
      {chargeService && <label><input type="checkbox" disabled={!access.products} name="chargeExempt" /> شناسه، واحد و معافیت این خدمت را تأیید می‌کنم.</label>}
      {access.products && <Button type="submit">ذخیره تنظیمات خدمت</Button>}
    </form>}
    </>}
    {!products && !initial && <div className="space-y-2 border-t pt-3">
      <h3 className="font-bold">پیش‌نویس از روی قبض صادرشده</h3>
      <label>شماره قبض<Input dir="ltr" className="max-w-xs" value={number} maxLength={40}
        onChange={e => { setNumber(e.target.value); show(null); notify(''); }} /></label>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={!number.trim()} onClick={() => preview()}>پیش‌نمایش</Button>
        <Button type="button" variant="outline" disabled={!number.trim()} onClick={() => openBill(number)}>بازیابی پیش‌نویس</Button>
      </div>
    </div>}
    <p role="status">{busy ? 'در حال بررسی…' : message}</p>
    {draft && <article className="space-y-2 rounded-lg border p-3">
      <strong>{shown.version ? 'پیش‌نمایش' : draft.allocation ? 'شماره‌گذاری شده' : 'پیش‌نویس ذخیره‌شده'} · {draft.buyer} · <bdi>{draft.number}</bdi> · <bdi>{draft.issuedOn}</bdi></strong>
      {!manual && <p>شماره اقتصادی <bdi>{draft.tinb || '—'}</bdi> · کد پستی <bdi>{draft.bpc || '—'}</bdi></p>}
      {manual && <div className="rounded-lg bg-muted p-3">
        <p>صورتحساب مستقل · {draft.naturalOrLegal==='legal'?'حقوقی':'حقیقی'} · {draft.buyerId} · {draft.tinb || draft.bpc}</p>
        <p>تسویه {['','نقدی','نسیه','ترکیبی'][draft.setm]} · دریافتی {money(draft.paid)} · مانده {money(draft.total-draft.paid)} ریال</p>
        {draft.trn && <p>پیگیری دریافت <bdi>{draft.trn}</bdi></p>}
      </div>}
      {charge && <p role="alert">ذخیرهٔ سند، ابطال مستقیم قبض را مسدود می‌کند.</p>}
      {shown.cancelled && <p role="alert">قبض مبنا دیگر معتبر نیست یا تسویه اصلاحی دارد.</p>}
      <div className="overflow-auto"><table className="w-full whitespace-nowrap text-right [&_td]:p-2 [&_th]:p-2">
        <thead><tr>{['کالا یا خدمت','شناسه','مقدار',...(manual || charge ? ['بهای واحد','ناخالص','تخفیف'] : []),'مبلغ پایه','درصد','مالیات','جمع ریال'].map(h => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{draft.lines.map((l,i) => <tr key={i} className="border-t">
          <td>{l.title}{charge && l.exemptionReference && <p className="text-xs">مرجع معافیت · {l.exemptionReference}</p>}</td><td>{l.sstid}</td><td>{money(l.quantity)} {l.unit}</td>{(manual || charge) && <><td>{charge ? l.rate.toLocaleString('fa-IR', { maximumFractionDigits:8 }) : money(l.rate)}</td><td>{money(l.gross)}</td><td>{money(l.discount)}</td></>}<td>{money(l.amount)}</td>
          <td>{money(l.basisPoints / 100)}</td><td>{money(l.tax)}</td><td>{money(l.total)}</td>
        </tr>)}</tbody>
      </table></div>
      <p>پایه {money(draft.subtotal)} · مالیات {money(draft.tax)} · جمع {money(draft.total)} ریال</p>
      {draft.lines.some(l => l.rounding) && <p>اختلاف گرد کردن یک ریال در آبونمان طبق قبض حفظ شد.</p>}
      <label className="flex items-center gap-2 rounded-md border p-3">
        <input type="checkbox" className="size-4" disabled={!!draft.allocation || !!shown.head || !!shown.history?.length || (!shown.version && !access.update)} checked={!!draft.sentViaSepidar}
          onChange={e => changeSepidar(e.target.checked)} />
        این صورتحساب از سپیدار ارسال شده است
      </label>
      {draft.sentViaSepidar && <p>طبق اعلام کاربر، از ارسال مجدد در نیما کنار گذاشته می‌شود.</p>}
      {shown.version && <Button onClick={() => preview(shown.version)}>ذخیره پیش‌نویس بدون ارسال</Button>}
      {draft.allocation && <section role="status" className="rounded-lg border bg-muted p-3">
        <strong>شماره مالیاتی قطعی { !shown.history?.length && '· ارسال نشده' }</strong>
        <code className="block break-all" dir="ltr">{draft.allocation.taxid}</code>
        <p>حافظه <bdi>{draft.allocation.memory}</bdi> · سریال {money(draft.allocation.serial)} ·
          {new Date(draft.allocation.issuedAt).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'})}</p>
        <details><summary>مشاهده نسخه ثبت‌شده</summary>
          <pre dir="ltr" className="max-h-96 overflow-auto text-left text-xs">{JSON.stringify(draft.allocation.invoice,null,2)}</pre>
        </details>
      </section>}
      {access.admin && access.batch && draft.allocation && !draft.sentViaSepidar &&
        <section key={draft._id} className="space-y-2 rounded-lg border p-3">
          {!shown.history?.length && !shown.cancelled && !shown.head &&
            <form className="space-y-3" onSubmit={e=>{
              e.preventDefault();
              const typed = new FormData(e.currentTarget).get('taxid').trim();
              if (typed!==draft.allocation.taxid) return notify('شماره مالیاتی واردشده با شماره قطعی یکسان نیست.');
              deliver('submit',typed);
            }}>
              <p className="font-bold text-destructive">ارسال واقعی به سامانه مؤدیان · اقدام مالیاتی</p>
              <p>{draft.buyer} · {money(draft.total)} ریال · {draft.allocation.invoice.header.setm===2?'نسیه':draft.allocation.invoice.header.setm===1?'نقدی':'ترکیبی'}</p>
              {draft.number.startsWith('TEST-') && <p role="alert">این قبض با سیدر آزمایشی ساخته شده است. برای تست نرم‌افزار ارسال نکنید.</p>}
              <label className="block">شماره مالیاتی قطعی را برای تأیید وارد کنید
                <Input dir="ltr" name="taxid" autoComplete="off" required maxLength={22} />
              </label>
              <label className="block"><input type="checkbox" required /> معامله واقعی است، قبلاً ارسال نشده و ارسال آن به سازمان را تأیید می‌کنم.</label>
              <Button variant="destructive" type="submit">ارسال واقعی صورتحساب</Button>
            </form>}
          {['pending','unknown'].includes(shown.history?.[0]?.status) && <>
            <p>تا مشخص شدن نتیجه، ارسال مجدد مسدود است.</p>
            <Button type="button" onClick={()=>deliver('inquire')}>استعلام نتیجه از سازمان</Button>
          </>}
        </section>}
      {access.batch && !draft.allocation && draft._id && !shown.history?.length && !draft.sentViaSepidar && !shown.cancelled &&
        <NumberPreview allocated={allocation=>{show({...shown,draft:{...draft,allocation}}); onChange?.();}} draft={draft} manual={manual} admin={access.admin} key={draft._id} url={url} id={draft._id} />}
      {shown.history && <p>سوابق ارسال از نیما · {shown.history.length ? shown.history.length : 'ارسالی ثبت نشده است'}</p>}
      {shown.history?.map(h => <section key={h._id} className="rounded-lg border p-3 break-words">
        <p>شناسه درخواست <bdi>{h.uid}</bdi> · شماره پیگیری <bdi>{h.reference || '—'}</bdi></p>
        {(h.events?.length ? h.events : [h]).map((event,i) => <p key={i}>
          {new Date(event.at ?? h.updatedAt ?? h.createdAt).toLocaleString('fa-IR', { timeZone:'Asia/Tehran' })} · {statuses[event.status]} {event.errorCode} {taxError(event.errorCode)}
        </p>)}
      </section>)}
      {draft._id && <Adjustment key={draft._id + ':' + (shown.head?.taxid || '')} draft={draft} initial={shown.proposal}
        head={shown.head} chain={shown.chain ?? []}
        canRecord={access.update && (shown.history?.length ? shown.history[0].status==='accepted' : draft.sentViaSepidar)}
        recorded={entry=>show({...shown,head:entry,proposal:entry,chain:[...(shown.chain ?? []),entry]})}
        url={url} canCreate={access.create} />}
    </article>}
  </fieldset>;
}

function NumberPreview({ allocated, draft, url, id, admin, manual }) {
  const [series, setSeries] = useState(null);
  const [example, setExample] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function run(action) {
    setBusy(true);
    setMessage('');
    setExample(null);
    try { await action(); }
    catch (e) { setMessage(e.message); }
    finally { setBusy(false); }
  }
  function refresh() {
    setSeries(null);
    run(async () => {
      const { memoryId } = await api('/tax-workspace', { cache: 'no-store' });
      if (!memoryId) throw Error('ابتدا شناسه حافظه مالیاتی را ذخیره کنید.');
      const path = url + '/numbers/' + memoryId;
      const { last, transactions } = await api(path, { cache: 'no-store' });
      setSeries({ path, memoryId, last, transactions });
    });
  }
  function save(e) {
    e.preventDefault();
    const last = new FormData(e.currentTarget).get('last');
    run(async () => {
      const result = await api(series.path, { method: 'PUT', body: { last, previous: series.last } });
      setSeries({ ...series, last: result.last });
      setMessage('آخرین سریال ذخیره شد.');
    });
  }
  return <fieldset disabled={busy} className="space-y-2 border-t pt-3">
    <Button type="button" variant="outline" onClick={refresh}>{series ? 'تازه‌سازی شمارنده' : 'بررسی شماره مالیاتی'}</Button>
    {series && <>
      <p>حافظه <bdi>{series.memoryId}</bdi> · آخرین سریال {series.last === null ? 'تعیین نشده' : money(series.last)}</p>
      {admin && !series.transactions && <p role="status">دیتابیس مستقل است. برای ثبت قطعی شماره، MongoDB را با Replica Set اجرا کنید. پیش‌نمایش همچنان در دسترس است.</p>}
      {admin && <details key={series.memoryId + ':' + series.last} open={series.last === null}>
        <summary className="cursor-pointer">ثبت یا افزایش آخرین سریال حافظه</summary>
        <form className="space-y-2" onSubmit={save}>
          <label>آخرین سریال استفاده‌شده در مبنای ده
            <Input required dir="ltr" name="last" maxLength={12} inputMode="numeric" className="max-w-xs" />
          </label>
          <p>فقط برای حافظه‌ای که تاکنون استفاده نشده صفر وارد کنید. این مقدار برای همه صورتحساب‌های این حافظه است و قابل کاهش نیست.</p>
          <label className="block"><input type="checkbox" required /> آخرین سریال این حافظه را بررسی کرده‌ام.</label>
          <Button type="submit">ذخیره مقدار شمارنده</Button>
        </form>
      </details>}
      {!admin && series.last === null && <p>سوپریوزر باید شمارنده حافظه را ثبت کند.</p>}
      {series.last !== null && <Button type="button" onClick={() => run(async () => {
        const data = await api(series.path + '/preview/' + id, { cache: 'no-store' });
        setExample(data);
      })}>پیش‌نمایش شماره بدون مصرف سریال</Button>}
    </>}
    {series?.last != null && <SalePreview allocated={allocated} admin={admin && series.transactions} draft={draft} manual={manual} key={series.path + ':' + id + ':' + series.last} path={series.path} id={id} />}
    {example && <div className="rounded-md bg-muted p-3">
      <p>نمونه بر اساس زمان فعلی · شماره رزرو نشده است</p>
      <code className="block break-all" dir="ltr">{example.taxid}</code>
      <InvoiceTime ms={example.indatim} />
      <p>سریال {money(example.serial)} · هگزادسیمال <bdi>{example.inno}</bdi></p>
    </div>}
    <p role="status">{busy ? 'در حال بررسی…' : message}</p>
  </fieldset>;
}

function SalePreview({ allocated, admin, draft, path, id, manual }) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    body.setm = Number(body.setm);
    body.checkEnvelope = body.checkEnvelope === 'on';
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const data = await api(path + '/sale-preview/' + id, { method:'POST', body, cache:'no-store' });
      setResult({...data,input:body});
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  async function allocate(e) {
    e.preventDefault();
    if (busy || !result?.review) return;
    setBusy(true);
    setError('');
    try {
      const data = await api(path+'/allocate/'+id,{method:'POST',
        body:{...result.input,review:result.review,confirm:true}});
      allocated(data.allocation);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <details className="rounded-lg border p-3">
    <summary className="cursor-pointer font-bold">پیش‌نمایش صورتحساب اصلی نوع اول · الگوی فروش</summary>
    <p>این نمونه با زمان فعلی و اطلاعات تسویه سند ساخته می‌شود. الگوی اختصاصی قبوض خدماتی نیست. پیش‌نمایش سریال مصرف نمی‌کند. ثبت قطعی تأیید جداگانه دارد.</p>
    <form onSubmit={submit} onChange={() => { setResult(null); setError(''); }}>
      <fieldset disabled={busy} className="grid gap-3 py-3 sm:grid-cols-2">
        {manual ? <p className="sm:col-span-2">مشخصات خریدار و تسویه از سند مستقل خوانده می‌شود.</p> : <>
        <label>شماره اقتصادی خریدار<Input name="tinb" defaultValue={draft.tinb || ''} maxLength={14} inputMode="numeric" dir="ltr" /></label>
        <label>کد پستی شخص حقیقی بدون شماره اقتصادی<Input name="bpc" defaultValue={draft.bpc || ''} maxLength={10} inputMode="numeric" dir="ltr" /></label>
        <label>روش تسویه
          <select className="block w-full rounded-md border bg-background p-2" name="setm" required defaultValue="">
            <option value="">انتخاب روش</option><option value="1">نقدی</option>
            <option value="2">نسیه</option><option value="3">نقدی و نسیه</option>
          </select>
        </label>
        </>}
        <label className="flex items-center gap-2 sm:col-span-2">
          <input type="checkbox" name="checkEnvelope" />
          آزمون امضا و رمزنگاری با کلیدهای موقت روی سرور نیما
        </label>
        <label className="sm:col-span-2">شبیه‌سازی ارسال و استعلام با کلید موقت
          <select name="simulation" defaultValue="" className="block w-full rounded-md border bg-background p-2">
            <option value="">بدون شبیه‌سازی</option>
            <option value="success">دریافت رسید و پذیرش</option>
            <option value="pending">در انتظار بررسی</option>
            <option value="reject">رد به دلیل خطای نمونه</option>
            <option value="lost">قطع ارتباط و بازیابی با شناسه درخواست</option>
          </select>
        </label>
        <Button type="submit" className="self-end">{busy ? 'در حال تطبیق…' : 'ساخت پیش‌نمایش بدون ارسال'}</Button>
      </fieldset>
    </form>
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {result && <div className="space-y-2">
      <InvoiceTime ms={result.invoice.header.indatim} />
      <p>جمع {money(result.invoice.header.tbill)} ریال · {result.invoice.body.length} ردیف · {result.invoice.payments.length} پرداخت</p>
      {result.envelopeCheck && <p role="status" className="rounded-md border p-3">
        {result.envelopeCheck.verified
          ? 'امضا و بازیابی متن با کلیدهای آزمایشی موفق بود. سازمان مالیاتی این صورتحساب را بررسی نکرده است.'
          : 'آزمون محلی کامل نشد. دوباره تلاش کنید و دسترسی سرور به OpenSSL را بررسی کنید.'}
      </p>}
      {result.envelopeCheck?.delivery && <SimulationReport data={result.envelopeCheck.delivery} />}
      {result.warnings.map(w => <p role="alert" key={w}>{w}</p>)}
      <pre dir="ltr" className="max-h-96 overflow-auto rounded-md bg-muted p-3 text-left text-xs">{JSON.stringify(result.invoice, null, 2)}</pre>
      {admin && result.review && !result.input.simulation && !result.warnings.length &&
        result.envelopeCheck?.verified !== false && <form onSubmit={allocate} className="space-y-2 border-t pt-3">
          <p>شماره پیشنهادی <bdi>{result.invoice.header.taxid}</bdi></p>
          <p>زمان قطعی هنگام ثبت تعیین می‌شود. در صورت تغییر شماره باید پیش‌نمایش را تکرار کنید.</p>
          <label className="block"><input type="checkbox" required disabled={busy} /> این سند از سپیدار ارسال نشده است و مصرف دائمی یک سریال را تأیید می‌کنم.</label>
          <Button type="submit" disabled={busy}>{busy ? 'در حال ثبت…' : 'ثبت قطعی شماره بدون ارسال'}</Button>
        </form>}
    </div>}
  </details>;
}

function SimulationReport({ data }) {
  return <section className="rounded-lg border border-dashed p-3" role="status">
    <strong>نتیجه شبیه‌سازی محلی · بدون ارسال به سازمان</strong>
    <p>{data.receipt === 'pending' ? 'رسید آزمایشی دریافت شد.' : 'دریافت رسید تأیید نشد.'}
      {' '}استعلام با {data.lookup === 'uid' ? 'شناسه درخواست' : 'شماره پیگیری'} انجام شد.</p>
    <p>وضعیت آزمایشی · {statuses[data.status]} {data.errorCode && <span>{data.errorCode} · {taxError(data.errorCode)}</span>}</p>
    <p>این نتیجه در سوابق واقعی ثبت نمی‌شود.</p>
  </section>;
}

const kinds = { correct:'اصلاحی', cancel:'ابطالی', return:'برگشت از فروش' };

function Adjustment({ draft, initial, url, canCreate, head, chain, canRecord, recorded }) {
  const basis = head ? head.lines.map(row=>({...draft.lines[row.index],...row})) : draft.lines;
  const closed = head?.kind === 'cancel';
  const [kind, choose] = useState('correct');
  const [saved, setSaved] = useState(initial);
  const [preview, show] = useState(null);
  const [busy, lock] = useState(false);
  const [error, notify] = useState('');
  async function record(e) {
    e.preventDefault();
    if (busy) return;
    const values = new FormData(e.currentTarget);
    lock(true);
    notify('');
    try {
      const data = await api(url+'/drafts/'+draft._id+'/reference',{method:'POST',body:{
        taxid:values.get('taxid'),confirmed:values.has('confirmed'),
        revision:saved?.revision ?? 0,parent:head?.taxid ?? '',
      }});
      recorded(data.saved);
    } catch (err) { notify(err.message); }
    finally { lock(false); }
  }
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const values = new FormData(e.currentTarget);
    const rows = basis.map((_,i)=>({quantity:values.get('qty'+i), rate:values.get('rate'+i)}));
    const save = e.nativeEvent.submitter?.value === 'save';
    if (save && !preview) return;
    lock(true);
    notify('');
    try {
      const result = await api(url+'/drafts/'+draft._id+'/adjustment', {method:'POST',
        body:{kind,rows,parent:head?.taxid ?? '',reason:values.get('reason'),version:save ? preview.version : undefined}});
      if (save) { setSaved(result.saved); show(null); }
      else show(result);
    } catch (err) { notify(err.message); show(null); }
    finally { lock(false); }
  }
  function summary(item) {
    return <div className="space-y-1 rounded-lg bg-muted p-3">
      <strong>{kinds[item.kind]} · {item.reason}</strong>
      {item.irtaxid && <p>مرجع <bdi>{item.irtaxid}</bdi> · موضوع {item.ins}</p>}
      {item.lines.map(row=><p key={row.index}>{draft.lines[row.index].title} · {row.quantity} × {money(row.rate)} · با مالیات {money(row.total)} ریال</p>)}
      <p>مالیات {money(item.tax)} · جمع جدید {money(item.total)} · تغییر نسبت به مبنا <bdi>{money(item.total-(head?.total ?? draft.total))}</bdi> ریال</p>
    </div>;
  }
  if (!canCreate && !saved && !canRecord) return null;
  return <details className="space-y-3 rounded-lg border p-3">
    <summary className="cursor-pointer">اصلاح، ابطال و برگشت از فروش {saved && '· نسخه '+saved.revision}</summary>
    <p>پیش‌نویس داخلی است. سند اصلی و مانده حساب تغییر نمی‌کنند و ارسالی انجام نمی‌شود.</p>
    {chain.length>0 && <section className="space-y-1">
      <strong>زنجیره ثبت دستی · بدون استعلام سامانه</strong>
      {chain.map(row=><p key={row.taxid}>{kinds[row.kind] ?? 'اصلی'} · <bdi>{row.taxid}</bdi></p>)}
      <p>{closed ? 'زنجیره با ابطال بسته شد.' : 'مبلغ آخرین مرجع '+money(head.total)+' ریال'}</p>
    </section>}
    {error && <p role="alert">{error}</p>}
    {saved && !saved.taxid && <div role="status">آخرین نسخه ذخیره‌شده {summary(saved)}</div>}
    {canRecord && !closed && (!head || (saved?.irtaxid===head.taxid && !saved.taxid)) &&
      <form className="space-y-2 rounded-lg border p-3" onSubmit={record} key={saved?.revision ?? 0}>
        {!head && saved && <p>پس از ثبت شماره اصلی، نسخه داخلی قبلی در سوابق می‌ماند و باید پیش‌نویس ارجاعی را بر اساس شماره ثبت‌شده دوباره بسازید.</p>}
        <label>شماره مالیاتی {head ? kinds[saved.kind] : 'سند اصلی'} در کارپوشه
          <Input name="taxid" dir="ltr" minLength={22} maxLength={22} required />
        </label>
        <label className="block"><input type="checkbox" name="confirmed" required /> ثبت موفق سند، شماره و تطابق اقلام را در کارپوشه بررسی کردم. ثبت دستی قابل ویرایش نیست.</label>
        <Button type="submit" disabled={busy}>ثبت دستی شماره مالیاتی</Button>
      </form>}
    {canCreate && !closed && <form onSubmit={submit} onChange={()=>{show(null);notify('');}}>
      <fieldset disabled={busy} className="space-y-3">
        <label>نسخه جدید بر اساس {head ? 'آخرین مرجع' : 'سند اصلی'}
          <select className="mx-2 rounded border bg-background p-2" value={kind} onChange={e=>choose(e.target.value)}>
            {Object.entries(kinds).map(([id,title])=><option key={id} value={id}>{title}</option>)}
          </select>
        </label>
        {kind!=='cancel' && basis.map((row,i)=><div key={kind+i} className="grid items-end gap-2 sm:grid-cols-3">
          <span>{row.title} · مقدار اولیه {row.quantity}</span>
          <label>{kind==='return'?'مقدار باقی‌مانده':'مقدار جدید'}
            <Input required dir="ltr" inputMode="decimal" name={'qty'+i} defaultValue={row.quantity}/></label>
          <label>نرخ واحد (ریال)<Input required dir="ltr" inputMode="numeric" name={'rate'+i}
            readOnly={kind==='return'} defaultValue={row.rate}/></label>
        </div>)}
        <label>علت تغییر<Input name="reason" maxLength={500} required /></label>
        {preview && summary(preview.result)}
        <Button type="submit" value="preview" variant="outline">پیش‌نمایش</Button>
        {preview && <Button type="submit" value="save">ذخیره نسخه داخلی</Button>}
      </fieldset>
    </form>}
  </details>;
}
