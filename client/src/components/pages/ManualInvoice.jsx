import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import api from '@/lib/api';
import { useRequest, today } from './water/water';

const load = (url,signal) => api(url,{signal,cache:'no-store'});
const selectClass = 'block h-9 w-full rounded-md border bg-background px-2';
const fmt = n => n.toLocaleString('fa-IR');
const blank = id => ({ id, service:'', quantity:'1', discount:'0' });

export default function ManualInvoice({ companyId, saved }) {
  const url = '/tax-documents/' + companyId;
  const { data, error, reload } = useRequest(load,url);
  const [lines, setLines] = useState([blank(1)]);
  const [method, setMethod] = useState('');
  const [type, setType] = useState('legal');
  const [profile, setProfile] = useState(null);
  const [buyerId, setBuyerId] = useState('');
  const [preview, setPreview] = useState(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  if (error) return <p role="alert">{error} <Button onClick={reload}>تلاش مجدد</Button></p>;
  if (!data) return <p>در حال دریافت خدمات…</p>;
  const catalog = data.services.filter(s=>s.isActive && !['charge-fixed','charge-variable'].includes(s.code)).map(s=>({
    ...s, product:data.products.find(p=>p.active && p.service===s._id),
  })).filter(s=>s.product);
  function invalidate() { setPreview(null); setNotice(''); }
  async function lookup() {
    if (busy) return;
    invalidate();
    setBusy(true);
    try {
      const match = await api(url+'/buyer', { method:'POST', body:{ nationalId:buyerId } });
      setType(match.naturalOrLegal);
      setBuyerId(match.buyerId);
      setProfile(match);
    } catch (err) { setNotice(err.message); }
    finally { setBusy(false); }
  }
  function change(rows) { invalidate(); setLines(rows); }
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(new FormData(e.currentTarget));
    const save = e.nativeEvent.submitter?.value === 'save';
    if (save && !preview) return;
    const body = { ...values, lines, naturalOrLegal:type, setm:Number(method), pmt:Number(values.pmt),
      sentViaSepidar:values.sentViaSepidar === 'on', version:save ? preview.version : undefined };
    setBusy(true);
    setNotice('');
    try {
      const result = await api(url+'/manual',{method:'POST',body});
      if (save) saved(result.draft.number);
      else setPreview(result);
    } catch (err) { setNotice(err.message); setPreview(null); }
    finally { setBusy(false); }
  }

  return <form onSubmit={submit} onChange={invalidate}>
    <fieldset disabled={busy} className="space-y-5 leading-7">
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <h2 className="font-bold">صورتحساب مستقل · فروش کالا و خدمات</h2>
        <p className="text-muted-foreground">این پیش‌نویس مالیاتی قبض یا سند دریافت ایجاد نمی‌کند. همه مبالغ به ریال است.</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label>شماره داخلی (پیشوند خودکار M-)<Input dir="ltr" name="number" maxLength={30} required placeholder="1405-001" /></label>
          <label>تاریخ سند<Input dir="ltr" name="issuedOn" defaultValue={today()} required maxLength={10} /></label>
          <label>نوع خریدار<select className={selectClass} value={type} onChange={e=>{ setType(e.target.value); setBuyerId(''); setProfile(null); }}>
            <option value="legal">حقوقی</option><option value="natural">حقیقی</option>
          </select></label>
          <label>{type==='legal'?'شناسه ملی':'کد ملی'}
            <Input name="buyerId" inputMode="numeric" dir="ltr" required maxLength={type==='legal'?11:10}
              value={buyerId} onChange={e=>{ setBuyerId(e.target.value); if (profile?.buyerId) setProfile(null); }} />
          </label>
          <Button type="button" className="self-end" disabled={buyerId.length !== (type==='legal'?11:10)}
            onClick={lookup}>دریافت اطلاعات از پرونده</Button>
          {profile?.buyerId && <p role="status">اطلاعات پرونده بارگذاری شد. مشخصات خریدار را بررسی کنید.</p>}
          <label>نام خریدار<Input name="buyer" value={profile?.buyer ?? ''}
            onChange={e=>setProfile({...profile,buyer:e.target.value})} maxLength={150} required /></label>
          <label>شماره اقتصادی<Input name="tinb" inputMode="numeric" dir="ltr" required={type==='legal'}
            value={profile?.tinb ?? ''} onChange={e=>setProfile({...profile,tinb:e.target.value})} maxLength={type==='legal'?11:14}/></label>
          <label>کد پستی {type==='natural'?'(در نبود شماره اقتصادی الزامی)':'(اختیاری)'}
            <Input name="bpc" dir="ltr" inputMode="numeric" maxLength={10} value={profile?.bpc ?? ''}
              onChange={e=>setProfile({...profile,bpc:e.target.value})}/></label>
        </div>
      </section>
      {lines.map((l,i)=>{
        const selected = catalog.find(s=>s._id===l.service);
        const edit = changes => change(lines.map(r=>r.id===l.id ? {...r,...changes} : r));
        const field = (name,label,maxLength,mode='numeric',required=true) => <label>{label}
          <Input dir={mode==='text'?'rtl':'ltr'} required={required} maxLength={maxLength} inputMode={mode}
            value={l[name]??''} onChange={e=>edit({[name]:e.target.value})} />
        </label>;
        return <section key={l.id} className="rounded-xl border bg-card p-4">
          <div className="mb-3 flex items-center justify-between"><strong>ردیف {fmt(i+1)}</strong>
            <Button type="button" variant="outline" aria-label={'حذف ردیف '+(i+1)} disabled={lines.length===1}
              onClick={()=>change(lines.filter(r=>r.id!==l.id))}><Trash2/></Button></div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label>کالا یا خدمت<select className={selectClass} value={l.service} onChange={e=>edit({service:e.target.value})}>
              <option value="">ورود دستی</option>
              {catalog.map(s=><option key={s._id} value={s._id}>{s.title}</option>)}
            </select></label>
            {selected ? <p className="self-end rounded-md bg-muted p-2 lg:col-span-3">{selected.product.sstid} · {selected.unit} · مالیات {fmt(selected.product.basisPoints/100)}٪</p> : <>
              {field('title','شرح',120,'text')}{field('unit','واحد',40,'text')}
              {field('sstid','شناسه ۱۳ رقمی',13)}{field('mu','کد واحد (اختیاری)',8,'numeric',false)}
              {field('vat','درصد مالیات',6,'decimal')}
            </>}
            {field('quantity','مقدار',25,'decimal')}{field('rate','بهای واحد',16)}{field('discount','تخفیف کل ردیف',16)}
          </div>
        </section>;
      })}
      <Button type="button" variant="outline" disabled={lines.length>=100}
        onClick={()=>change([...lines,blank(lines.at(-1).id+1)])}><Plus/>افزودن ردیف</Button>
      <section className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label>تسویه<select required className={selectClass} value={method} onChange={e=>setMethod(e.target.value)}>
          <option value="">انتخاب روش</option><option value="1">نقدی</option><option value="2">نسیه</option><option value="3">نقدی و نسیه</option>
        </select></label>
        {method==='3' && <label>دریافتی با احتساب مالیات<Input required name="paid" inputMode="numeric" dir="ltr" maxLength={16}/></label>}
        {['1','3'].includes(method) && <>
          <label>روش دریافت<select name="pmt" className={selectClass} defaultValue="" required>
            <option value="">انتخاب کنید</option><option value="3">وجه نقد</option><option value="4">کارتخوان</option>
            <option value="5">درگاه</option><option value="6">کارت به کارت</option><option value="7">انتقال به حساب</option><option value="8">سایر</option>
          </select></label>
          <label>شماره پیگیری (اختیاری)<Input name="trn" inputMode="numeric" dir="ltr" maxLength={14}/></label>
        </>}
        <label className="col-span-full"><input type="checkbox" name="sentViaSepidar" /> این صورتحساب از سپیدار ارسال شده است</label>
      </section>
      <Button type="submit" value="preview">محاسبه و پیش‌نمایش</Button>
      {notice && <p role="alert" className="text-destructive">{notice}</p>}
      {busy && <p role="status">در حال بررسی…</p>}
      {preview && <section className="space-y-3 rounded-xl border bg-card p-4">
        <strong><bdi>{preview.draft.number}</bdi> · {preview.draft.buyer}</strong>
        <div className="overflow-auto"><table className="w-full whitespace-nowrap text-right [&_td]:p-2 [&_th]:p-2">
          <thead><tr>{['ردیف','شرح','ناخالص','تخفیف','پایه','مالیات','جمع'].map(t=><th key={t}>{t}</th>)}</tr></thead>
          <tbody>{preview.draft.lines.map((l,i)=><tr className="border-t" key={i}><td>{fmt(i+1)}</td><td>{l.title}</td>
            {['gross','discount','amount','tax','total'].map(k=><td key={k}>{fmt(l[k])}</td>)}</tr>)}</tbody>
        </table></div>
        <p>پایه {fmt(preview.draft.subtotal)} · مالیات {fmt(preview.draft.tax)} · جمع {fmt(preview.draft.total)} ریال</p>
        <p>دریافتی {fmt(preview.draft.paid)} · مانده {fmt(preview.draft.total-preview.draft.paid)} ریال</p>
        <Button type="submit" value="save">ذخیره پیش‌نویس بدون ارسال</Button>
      </section>}
    </fieldset>
  </form>;
}
