import { useState } from 'react';
import { Link, useLocation } from 'wouter';
import api from '@/lib/api';
import { useStore } from '@/store/store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { WaterDate as DateField } from '../water/WaterDate';
import { selectClass } from '../water/water';
import { ChargeLines, Loading, Pages } from './Shared';
import { useAction, useData } from './hooks';
import { canIssue, fmt, lineTotals, methodName, period, requestId, selectRows } from './charge';

export default function ChargeBilling({ setBusy }) {
  const allowed = useStore(s => canIssue(s.user?.permissions));
  const params = new URLSearchParams(window.location.search);
  if (allowed && params.has('contract')) return <FromCoverage params={params} setBusy={setBusy} />;
  return allowed ? <Wizard setParentBusy={setBusy} /> : <p role="alert">مجوز صدور شارژ ندارید.</p>;
}

function FromCoverage({ params, setBusy }) {
  const start = params.get('start'), end = params.get('end');
  const query = useData('/charge/reports/coverage?' + new URLSearchParams({ contract:params.get('contract'), start, end }));
  if (!query.data) return <Loading request={query} />;
  const row = query.data.rows[0];
  if (!row?.parts.some(p => !p.bill && p.start === start && p.end === end))
    return <Link href="/charge/reports">پوشش تغییر کرده است. گزارش را دوباره بررسی کنید.</Link>;
  return <Wizard setParentBusy={setBusy} initial={{ row, start, end }} />;
}

function Contracts({ selected, setSelected }) {
  const [filters, setFilters] = useState({ page: 1 });
  const query = useData('/charge/contracts?' + new URLSearchParams(filters));
  const rows = query.data?.contracts ?? [];
  const eligible = rows.filter(r => !r.embedded);
  const checked = eligible.length > 0 && eligible.every(r => selected[r._id]);
  function choose(items, value) { setSelected(prev => selectRows(prev, items, value)); }
  return <>
    <form className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr_auto]" onSubmit={e => {
      e.preventDefault();
      setFilters({ ...Object.fromEntries(new FormData(e.currentTarget)), page: 1 });
    }}>
      <Input type="search" name="search" placeholder="شماره قرارداد یا نام مالک" />
      <Input name="minArea" placeholder="حداقل مساحت" inputMode="decimal" />
      <Input name="maxArea" placeholder="حداکثر مساحت" inputMode="decimal" />
      <Button variant="outline" type="submit">جست‌وجو</Button>
    </form>
    {!query.data ? <Loading request={query} /> : <>
      <div className="flex items-center justify-between gap-2">
        <label><input type="checkbox" disabled={!eligible.length} checked={checked}
          onChange={e => choose(eligible, e.target.checked)} /> انتخاب همهٔ این صفحه</label>
        <Button type="button" size="sm" variant="ghost" onClick={() => setSelected({})}>پاک کردن انتخاب‌ها</Button>
      </div>
      <div className="divide-y rounded-xl border">
        {!rows.length && <p className="p-4">قراردادی پیدا نشد.</p>}
        {rows.map(r => <label key={r._id} className="flex cursor-pointer items-center gap-3 p-3 hover:bg-muted/40">
          <input type="checkbox" disabled={r.embedded} checked={!!selected[r._id]} onChange={e => choose([r], e.target.checked)} />
          <span className="flex-1"><strong>قرارداد {fmt(r.contractNumber)}</strong> · {r.owner}
            <span className="block text-xs text-muted-foreground">{r.embedded ? 'نیازمند تبدیل قرارداد قدیمی' :
              <><bdi>{r.contractStartDate || 'فاقد تاریخ شروع'}</bdi> تا <bdi>{r.contractEndDate || 'ادامه دارد'}</bdi></>}</span>
          </span><span>{fmt(r.area)} مترمربع</span>
        </label>)}
      </div>
      <Pages page={filters.page} pages={query.data.pagination.totalPages} change={page => setFilters({ ...filters, page })} />
    </>}
  </>;
}

function Wizard({ setParentBusy, initial }) {
  const [, navigate] = useLocation();
  const options = useData('/charge/options');
  const [step, setStep] = useState(initial ? 1 : 0);
  const [selection, select] = useState(initial ? { [initial.row.id]: initial.row } : {});
  const [form, setForm] = useState(initial ? { periodStart:initial.start, periodEnd:initial.end } : {});
  const [preview, setPreview] = useState(null);
  const [picked, pick] = useState({});
  const [values, edit] = useState({});
  const [confirmed, confirmWarnings] = useState(false);
  const [page, setPage] = useState(1);
  const { busy, run, error } = useAction();
  const selected = Object.values(selection);
  const defaults = options.data;
  if (!defaults) return <Loading request={options} />;
  const input = { contractIds: Object.keys(selection), calculationMethod: defaults.calculationMethod,
    dueOn: defaults.dueOn, ...form };
  const change = key => value => setForm(prev => ({ ...prev, [key]: value }));
  const chosen = preview?.results.flatMap(r => r.candidates).filter(c => picked[c.key]) ?? [];
  const amounts = chosen.map(c => lineTotals(c.lines, values[c.key]));
  const valid = chosen.length > 0 && amounts.every(a => a.valid);
  const total = amounts.reduce((sum, a) => sum + a.total, 0);
  function calculate() {
    run(async () => {
      const data = await api('/charge/preview', { method: 'POST', body: input });
      setPreview({ ...data, requestId: requestId() });
      pick(Object.fromEntries(data.results.flatMap(r => r.candidates.map(c => [c.key, true]))));
      edit({}); confirmWarnings(false); setPage(1); setStep(2);
    });
  }
  function save() {
    run(async () => {
      setParentBusy?.(true);
      try {
        const { batch } = await api('/charge/batches', { method: 'POST', body: {
          ...input, title: form.title?.trim() || undefined, requestId: preview.requestId,
          fingerprint: preview.fingerprint, confirmWarnings: confirmed,
          selectedKeys: chosen.length ? chosen.map(c => c.key) : undefined,
          discounts: chosen.map((c, i) => ({ key: c.key, amounts: amounts[i].amounts })),
        } });
        navigate('/bill-batches/' + batch._id);
      } finally { setParentBusy?.(false); }
    });
  }
  const errorsOnly = preview && !preview.count && preview.results.some(r => r.errors.length);
  return <main dir="rtl" className="mx-auto max-w-5xl space-y-4 text-sm">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-xl font-bold">صدور شارژ شهرک</h1>
      <Link href="/bill-batches" className="text-primary underline">ادامهٔ پیش‌نویس‌ها</Link>
    </header>
    <ol className="grid grid-cols-4 gap-1">
      {['قراردادها', 'تنظیم دوره', 'پیش‌نمایش', 'صدور'].map((name, i) =>
        <li key={name} aria-current={i === step ? 'step' : undefined}
          className={'rounded-lg p-2 text-center ' + (step === i ? 'bg-primary text-primary-foreground' : 'bg-muted')}>
          {fmt(i + 1)}. {name}</li>)}
    </ol>
    <fieldset disabled={busy} className="min-w-0 space-y-4 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap justify-between gap-2 font-semibold">
        <span>{fmt(selected.length)} قرارداد منتخب</span>
        <span>مجموع زمین {fmt(selected.reduce((n, r) => n + r.area, 0))} مترمربع</span>
      </div>
      {step === 0 && <Contracts selected={selection} setSelected={select} />}
      {step === 1 && <>
        <Input placeholder="عنوان عملیات (اختیاری)" maxLength={150} value={form.title ?? ''}
          onChange={e => change('title')(e.target.value)} />
        <div className="grid gap-4 sm:grid-cols-2">
          <DateField title="شروع دوره" value={form.periodStart || ''} change={change('periodStart')} />
          <DateField title="پایان دوره (شامل این روز)" value={form.periodEnd || ''} change={change('periodEnd')} />
          <label>روش محاسبه<select className={selectClass} value={input.calculationMethod}
            onChange={e => change('calculationMethod')(e.target.value)}>
            {Object.entries(methodName).map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select></label>
          <DateField title="سررسید" value={input.dueOn} change={change('dueOn')} />
        </div>
        <p className="leading-7 text-muted-foreground">شارژ سالانه برابر است با مبلغ ثابت قرارداد به‌علاوه مساحت زمین ضرب در نرخ هر مترمربع.
          هر ردیف متناسب با مدت مالکیت و اعتبار تعرفه تا نزدیک‌ترین مضرب {fmt(defaults.roundingUnit)} ریال گرد می‌شود.</p>
      </>}
      {step === 2 && <>
        <p>{methodName[preview.calculationMethod]} · گرد کردن {fmt(preview.roundingUnit)} ریال · سررسید <bdi>{preview.dueOn}</bdi></p>
        {preview.results.slice((page - 1) * 10, page * 10).map(r => <section key={r.contractId} className="space-y-3 border-t pt-3">
          <h2 className="font-bold">قرارداد {fmt(r.contractNumber ?? selection[r.contractId]?.contractNumber)}</h2>
          {r.reason && <p>{r.reason}</p>}
          {r.errors.map((e, i) => <p role="alert" key={i} className="text-destructive">{e.message}</p>)}
          {r.warnings.map(w => <p className="rounded-lg bg-amber-500/10 p-2" key={w}>{w}</p>)}
          {r.requiresConfirmation && r.free?.map(f => <p key={f.start}>بازهٔ آزاد <bdi>{period(f)}</bdi></p>)}
          {r.candidates.map(c => <div key={c.key} className="space-y-2">
            <label className="flex flex-wrap items-center gap-2 font-semibold">
              <input type="checkbox" checked={!!picked[c.key]} onChange={e => pick({ ...picked, [c.key]: e.target.checked })} />
              {preview.ownerNames[c.contractor] || c.contractor} · <bdi>{period(c)}</bdi>
            </label>
            <ChargeLines lines={c.lines} values={values[c.key]} change={picked[c.key] ?
              v => edit({ ...values, [c.key]: v }) : undefined} />
          </div>)}
        </section>)}
        <Pages page={page} pages={Math.ceil(preview.results.length / 10)} change={setPage} />
        {preview.requiresConfirmation && <label className="block"><input type="checkbox" checked={confirmed}
          onChange={e => confirmWarnings(e.target.checked)} /> هشدارها و بازه‌های آزاد پیشنهادی را بررسی و تأیید کردم.</label>}
        <p className="font-bold">{fmt(chosen.length)} قبض منتخب · {valid ? fmt(total) + ' ریال' : '—'}</p>
        <p className="text-muted-foreground">ذخیرهٔ پیش‌نویس بدهی ایجاد نمی‌کند. صدور قطعی در مرحلهٔ بعد نیاز به تأیید دارد.</p>
      </>}
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <footer className="flex flex-wrap justify-between gap-2">
        {step > 0 && <Button variant="outline" onClick={() => setStep(step - 1)}>بازگشت</Button>}
        {step === 0 && <Button disabled={!selected.length} onClick={() => setStep(1)}>تنظیم دوره</Button>}
        {step === 1 && <Button disabled={!input.periodStart || !input.periodEnd || !input.dueOn} onClick={calculate}>محاسبه و پیش‌نمایش</Button>}
        {step === 2 && <Button disabled={(!valid && !errorsOnly) || (preview.requiresConfirmation && !confirmed)}
          onClick={save}>{errorsOnly ? 'ذخیره برای پیگیری خطاها' : 'ذخیره و ادامهٔ صدور'}</Button>}
      </footer>
    </fieldset>
  </main>;
}
