import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import api from '@/lib/api';

export default function TaxBatch({ selected, company, clear, setRunning }) {
  const [results, setResults] = useState({});
  const [busy, setBusy] = useState(false);
  const controller = useRef(null);
  useEffect(() => () => controller.current?.abort(), []);
  const passed = selected.filter(r=>results[r._id]?.ok).length;
  async function run(e) {
    e.preventDefault();
    if (controller.current || !company.memoryId) return;
    const values = new FormData(e.currentTarget);
    const task = new AbortController();
    controller.current = task;
    setBusy(true);
    setRunning(true);
    setResults({});
    try {
      for (const { _id } of selected) {
        if (task.signal.aborted) break;
        const body = { setm:Number(values.get('method-'+_id)), tinb:values.get('tinb-'+_id),
          bpc:values.get('bpc-'+_id), checkEnvelope:true };
        if (!body.tinb && !body.bpc) {
          delete body.tinb;
          delete body.bpc;
        }
        let result;
        try {
          const data = await api('/tax-documents/'+company.companyId+'/numbers/'+company.memoryId+'/sale-preview/'+_id,
            { method:'POST', body, signal:task.signal, cache:'no-store' });
          const ok = data.envelopeCheck?.verified === true && !data.warnings.length;
          result = { ok, text: !data.envelopeCheck?.verified ? 'آزمون رمزنگاری کامل نشد.' :
            data.warnings.join(' · ') || 'تطبیق و امضای آزمایشی موفق بود.' };
        } catch (error) {
          if (task.signal.aborted) break;
          result = { ok:false, text:error instanceof TypeError ? 'ارتباط با سرور برقرار نشد.' : error.message };
        }
        setResults(old=>({...old,[_id]:result}));
      }
    } finally {
      controller.current = null;
      setBusy(false);
      setRunning(false);
    }
  }
  return <form onSubmit={run} className="space-y-3 rounded-xl border bg-card p-4">
    <strong>{selected.length.toLocaleString('fa-IR')} سند برای آزمون محلی</strong>
    <p className="text-xs leading-6 text-muted-foreground">برای قبض‌ها روش تسویه را انتخاب کنید. اگر هر دو فیلد خریدار خالی باشند، اطلاعات ذخیره‌شده در پیش‌نویس استفاده می‌شود. برای شخص حقیقی بدون شماره اقتصادی، کد پستی لازم است. این آزمون سریال مصرف نمی‌کند و نتیجه را در سوابق ارسال ثبت نمی‌کند.</p>
    {!company.memoryId && <p role="alert">ابتدا سوپریوزر باید حافظه مالیاتی و شمارنده را تنظیم کند.</p>}
    <fieldset disabled={busy} className="max-h-96 space-y-3 overflow-y-auto">
      {selected.map(({_id,buyer,number,source})=><div key={_id} className="grid items-end gap-2 border-t pt-2 md:grid-cols-4"
        onChange={()=>setResults(old=>({...old,[_id]:null}))}>
        <strong>{buyer} · <bdi>{number}</bdi></strong>
        {source==='manual' ? <p>اطلاعات تسویه از سند مستقل خوانده می‌شود.</p> : <>
        <label>تسویه<select name={'method-'+_id} required defaultValue="" className="block h-9 w-full rounded-md border bg-background px-2">
          <option value="">انتخاب روش</option><option value="1">نقدی</option><option value="2">نسیه</option><option value="3">ترکیبی</option>
        </select></label>
        <label>شماره اقتصادی<Input name={'tinb-'+_id} dir="ltr" maxLength={14} inputMode="numeric" /></label>
        <label>کد پستی<Input name={'bpc-'+_id} dir="ltr" maxLength={10} inputMode="numeric" /></label>
        </>}
        {results[_id] && <p className={'md:col-span-4 '+(results[_id].ok?'text-emerald-700 dark:text-emerald-300':'text-destructive')}>{results[_id].text}</p>}
      </div>)}
    </fieldset>
    <div className="flex flex-wrap items-center gap-2">
      <Button type="submit" disabled={busy || !company.memoryId}>آزمون گروهی بدون ارسال</Button>
      {busy ? <Button type="button" variant="outline" onClick={()=>controller.current?.abort()}>توقف آزمون</Button> :
        <Button type="button" variant="outline" onClick={clear}>لغو انتخاب‌ها</Button>}
      <span role="status">{selected.filter(r=>results[r._id]).length.toLocaleString('fa-IR')} بررسی شد · {passed.toLocaleString('fa-IR')} موفق</span>
    </div>
  </form>;
}
