import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import api from '@/lib/api';

const fmt = n => n.toLocaleString('fa-IR');

export default function PaymentAllocation({ payment, bills, canReverse, path, done }) {
  const [manual, setManual] = useState(false);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function send(action, mode, rows) {
    setBusy(true);
    setError('');
    try {
      const result = await api(path + '/' + payment._id + '/allocate', {
        method: 'POST', body: { action, mode, rows, token: preview?.token },
      });
      if (action === 'preview') setPreview({ ...result, mode, input: rows });
      else await done(result.partial ? 'مانده بعضی قبض‌ها تغییر کرد. ردیف‌های اعمال‌شده را بررسی کنید.' :
        'مانده‌ها به‌روز شد. اعتبار باقی‌مانده این پرداخت ' + fmt(result.remaining) + ' ریال');
    } catch (err) {
      setError(err.message);
      setPreview(null);
    } finally { setBusy(false); }
  }
  if (payment.status !== 'approved') return null;
  return <fieldset disabled={busy} className="space-y-2 rounded-lg bg-muted/50 p-3">
    {payment.allocations?.map((row, i) => <p key={i}>
      <bdi>{row.number}</bdi> · {row.service} · تخصیص {fmt(row.amount)} ریال
    </p>)}
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {payment.operation?.mode === 'reverse' && !canReverse ? <p>ادامه برگشت تخصیص در اختیار سوپریوزر است.</p> :
      payment.operation ? <Button onClick={() => send('resume')}>ادامه عملیات ناتمام</Button> : preview ?
      <div className="space-y-2">
        <strong>{preview.mode === 'reverse' ? 'برگشت همه تخصیص‌های این پرداخت' : 'پیش‌نمایش تخصیص'}</strong>
        {preview.rows.map((r, i) => <p key={i}><bdi>{r.number}</bdi> · {r.service} · {fmt(r.amount)} ریال</p>)}
        <p>اعتبار باقی‌مانده این پرداخت {fmt(preview.remaining)} ریال</p>
        <Button onClick={() => send('apply', preview.mode, preview.input)}>تأیید نهایی</Button>
        <Button variant="ghost" onClick={() => setPreview(null)}>انصراف</Button>
      </div> : <>
        <p>قابل تخصیص {fmt(payment.available)} ریال</p>
        {payment.available > 0 && bills.length > 0 && <>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => send('preview', 'fifo')}>خودکار از قدیمی‌ترین قبض</Button>
            <Button variant="outline" onClick={() => setManual(!manual)}>تخصیص دستی</Button>
          </div>
          {manual && <form className="space-y-3" onSubmit={e => {
            e.preventDefault();
            const rows = [...new FormData(e.currentTarget)].filter(([, v]) => v.trim())
              .map(([line, amount]) => ({ line, amount }));
            send('preview', 'manual', rows);
          }}>
            {bills.map(b => <div key={b._id} className="space-y-2 border-t pt-2">
              <strong><bdi>{b.number}</bdi> · <bdi>{b.issuedOn}</bdi> · مانده {fmt(b.total - b.paid)} ریال</strong>
              {b.lines.filter(l => l.total > l.paid).map(l => <label key={l._id} className="block">
                {l.serviceTitle} · مانده {fmt(l.total - l.paid)}
                <Input name={l._id} inputMode="numeric" placeholder="مبلغ تخصیص (ریال)" />
              </label>)}
            </div>)}
            <Button type="submit">پیش‌نمایش دستی</Button>
          </form>}
        </>}
        {canReverse && !!payment.allocations?.length &&
          <Button variant="outline" onClick={() => send('preview', 'reverse')}>برگشت تخصیص‌ها</Button>}
      </>}
  </fieldset>;
}
