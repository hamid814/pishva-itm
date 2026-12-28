import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { fmt, lineTotals, period } from './charge';

export function Loading({ request }) {
  return request.error ? <p role="alert" className="text-destructive">{request.error}
    <Button variant="link" onClick={request.reload}>تلاش مجدد</Button></p> : <p role="status">در حال دریافت اطلاعات…</p>;
}

export function Pages({ page, pages, change }) {
  if (!(pages > 1)) return null;
  return <div className="flex items-center justify-between gap-2">
    <Button type="button" size="sm" variant="outline" disabled={page <= 1} onClick={() => change(page - 1)}>قبلی</Button>
    <span>صفحه {fmt(page)} از {fmt(pages)}</span>
    <Button type="button" size="sm" variant="outline" disabled={page >= pages} onClick={() => change(page + 1)}>بعدی</Button>
  </div>;
}

export function ChargeLines({ lines, values, change }) {
  const { amounts, total, valid } = lineTotals(lines, values);
  return <div className="space-y-2">
    {lines.map((l, i) => {
      const c = l.charge;
      const fixed = l.serviceCode === 'charge-fixed';
      return <div key={l._id ?? i} className="grid items-center gap-3 rounded-lg bg-muted/50 p-3 sm:grid-cols-[1fr_9rem_9rem]">
        <div className="space-y-1">
          <strong>{l.serviceTitle} · {c.tariffTitle}</strong>
          <p dir="ltr" className="text-right">{period(c)}</p>
          <p className="text-xs leading-6 text-muted-foreground">نرخ سالانه {fmt(fixed ? c.annualFixedAmount : c.annualRate)}
            {' · '}ضریب <bdi>{c.periodFactor.numerator}/{c.periodFactor.denominator}</bdi>
            {' · '}نرخ دوره {fmt(l.rate)} × {fmt(l.quantity)} {l.unit}</p>
        </div>
        {change ? <label>تخفیف (ریال)<Input dir="ltr" inputMode="numeric" value={values?.[i] ?? l.discount ?? 0}
          aria-invalid={!Number.isFinite(amounts[i])} onChange={e => change({ ...values, [i]: e.target.value })} /></label>
          : <span>تخفیف {fmt(l.discount)}</span>}
        <div className="text-left tabular-nums"><p className="text-xs">ناخالص {fmt(l.amount)}</p>
          <strong>خالص {Number.isFinite(amounts[i]) ? fmt(l.amount - amounts[i]) : '—'}</strong></div>
      </div>;
    })}
    {valid ? <p className="text-left font-bold">جمع خالص {fmt(total)} ریال</p>
      : <p role="alert" className="text-destructive">تخفیف باید عدد صحیح بین صفر و مبلغ ردیف باشد و جمع قبض مثبت بماند.</p>}
  </div>;
}
