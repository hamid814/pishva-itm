import { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { Button } from '@/components/ui/button';
import { useStore } from '@/store/store';
import api from '@/lib/api';
import { WaterDate as DateField } from '../water/WaterDate';
import { ChargeLines, Loading, Pages } from '../charge/Shared';
import { useAction, useData } from '../charge/hooks';
import { canIssue, fmt, lineTotals, methodName, period, requestId, statusName } from '../charge/charge';
import { Details } from '../Bills';

const item = b => ({ billId: b._id, __v: b.__v });
const post = (url, body) => api(url, { method: 'POST', body });
const states = { draft: 'پیش‌نویس', issued: 'صادرشده', paid: 'پرداخت‌شده', partial: 'پرداخت ناقص', cancelled: 'باطل‌شده' };

function EditDraft({ bill, close, saved }) {
  const [values, edit] = useState({});
  const [dueOn, setDue] = useState(bill.dueOn);
  const { busy, run, error } = useAction();
  const totals = lineTotals(bill.lines, values);
  const path = '/bills/' + bill._id + '/draft';
  function save(remove) {
    if (remove && !window.confirm('این پیش‌نویس حذف شود؟')) return;
    run(async () => {
      const body = { __v: bill.__v };
      if (!remove) {
        body.dueOn = dueOn;
        body.discounts = bill.lines.map((l, i) => ({ line: l._id, discount: totals.amounts[i] }));
      }
      await api(path, { method: remove ? 'DELETE' : 'PATCH', body });
      saved();
    });
  }
  return <fieldset disabled={busy} className="min-w-0 space-y-3">
    <DateField title="سررسید" value={dueOn} change={setDue} />
    <ChargeLines lines={bill.lines} values={values} change={edit} />
    {error && <p role="alert" className="text-destructive">{error}</p>}
    <div className="flex flex-wrap gap-2">
      <Button disabled={!totals.valid || !dueOn} onClick={() => save(false)}>ذخیرهٔ تغییرات</Button>
      <Button variant="outline" onClick={close}>انصراف</Button>
      <Button variant="ghost" className="mr-auto text-destructive" onClick={() => save(true)}>حذف پیش‌نویس</Button>
    </div>
  </fieldset>;
}

export default function BillBatchDetails({ params }) {
  const permissions = useStore(s => s.user?.permissions);
  return permissions?.includes('bills.read')
    ? <Batch key={params.id} id={params.id} issue={canIssue(permissions)} />
    : <p role="alert">مجوز مشاهدهٔ قبوض ندارید.</p>;
}

function Batch({ id, issue }) {
  const [, navigate] = useLocation();
  const base = '/bill-batches/' + id;
  const [page, changePage] = useState(1);
  const [selected, select] = useState({});
  const [editing, edit] = useState('');
  const [details, show] = useState('');
  const [review, setReview] = useState(null);
  const [result, setResult] = useState(null);
  const query = useData(base + '?page=' + page);
  const { busy, run, error } = useAction();
  if (!query.data) return <Loading request={query} />;
  const { batch, bills, pagination } = query.data;
  const drafts = bills.filter(b => b.status === 'draft');
  const manage = issue && batch.type === 'charge';
  const valid = review?.results.filter(r => !r.error && r.status === 'draft') ?? [];
  const total = valid.reduce((n, r) => n + r.total, 0);
  const reset = () => { edit(''); setReview(null); select({}); query.reload(); };
  function validate(items) {
    run(async () => {
      setResult(null);
      const data = await post(base + '/validate', { items });
      setReview({ ...data, all: !items, requestId: requestId() });
    });
  }
  function finalize() {
    if (!window.confirm('صدور قطعی ' + fmt(valid.length) + ' قبض به مبلغ ' + fmt(total) + ' ریال تأیید می‌شود؟')) return;
    run(async () => {
      const body = { confirm: true, requestId: review.requestId, __v: review.__v,
        items: valid.map(({ billId, __v }) => ({ billId, __v })) };
      const response = await post(base + '/issue', body).catch(e => {
        if (e.data?.results) return e.data;
        throw e;
      });
      setResult(response);
      reset();
    });
  }
  function refresh() {
    if (!window.confirm('بازه‌ها و هشدارهای پیشنهاد جدید را تأیید می‌کنید؟ مبالغ پیش‌نویس‌ها با حفظ تخفیف‌های سازگار دوباره محاسبه می‌شوند.')) return;
    run(async () => {
      await post(base + '/validate', { refresh: true, confirm: true, fingerprint: review.fingerprint, __v: review.__v });
      reset();
    });
  }
  return <main className="mx-auto max-w-5xl space-y-4 text-sm" dir="rtl">
    <Link href="/bill-batches" className="text-primary underline">عملیات صدور گروهی</Link>
    <header className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap justify-between gap-2"><h1 className="text-xl font-bold">{batch.title}</h1>
        <span className="rounded-full bg-muted px-3 py-1">{statusName[batch.status]}</span></div>
      {batch.type === 'charge' && <p><bdi>{batch.periodStart}</bdi> تا <bdi>{batch.periodEnd}</bdi>
        {' · '}{methodName[batch.calculationMethod]} · {fmt(batch.contractIds.length)} قرارداد</p>}
      <div className="flex flex-wrap gap-4">
        <span>{fmt(batch.counts?.issued)} صادرشده</span><span>{fmt(batch.counts?.drafts)} پیش‌نویس</span>
        <span>{fmt(batch.counts?.errors)} خطا</span><strong>پیش‌نویس‌ها {fmt(batch.counts?.draftTotal)} ریال</strong>
      </div>
      {batch.failures.map((f, i) => <p key={i} className="break-words text-destructive">
        {f.contractId && <bdi>{f.contractId} · </bdi>}{f.message}</p>)}
    </header>
    {result && <section role="status" className="space-y-2 rounded-xl border p-4">
      <strong>{fmt(result.results.filter(r => r.number).length)} قبض صادر شد.</strong>
      <div className="max-h-44 overflow-auto">{result.results.map(r =>
        <p key={r.billId}>{r.number || r.error}</p>)}</div>
      {!!result.retry?.length && <Button disabled={busy} onClick={() => validate()}>بررسی دوبارهٔ باقی‌مانده‌ها</Button>}
    </section>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {manage && !review && <fieldset className="flex flex-wrap gap-2" disabled={busy || !!editing}>
      <Button disabled={!Object.keys(selected).length} onClick={() => validate(Object.values(selected))}>
        بررسی منتخب‌ها ({fmt(Object.keys(selected).length)})</Button>
      <Button variant="outline" onClick={() => validate()}>بازبینی همهٔ پیش‌نویس‌ها و خطاها</Button>
      {!batch.counts?.issued && <Button variant="ghost" className="text-destructive" onClick={() => {
        if (window.confirm('عملیات و تمام پیش‌نویس‌های آن حذف شوند؟')) run(async () => {
          await api(base, { method: 'DELETE', body: { __v: batch.__v } });
          navigate('/bill-batches');
        });
      }}>حذف عملیات</Button>}
    </fieldset>}
    {review && <fieldset disabled={busy} className="min-w-0 space-y-3 rounded-xl border border-primary p-4">
      <h2 className="font-bold">تأیید نهایی · {fmt(valid.length)} قبض معتبر · {fmt(total)} ریال</h2>
      <div className="max-h-56 overflow-auto">{review.results.map(r => <p key={r.billId} className="border-b py-2">
        قرارداد {fmt(review.preview.results.find(row => row.contractId === r.contractId)?.contractNumber)} ·
        {' '}{review.preview.ownerNames[r.contractor] || 'مالک نیازمند بازبینی'} · <bdi>{period(r)}</bdi> · {r.error || (fmt(r.total) + ' ریال · سررسید ' + r.dueOn)}</p>)}</div>
      {review.all && <details>
        <summary className="cursor-pointer text-primary">پیشنهاد محاسبهٔ جدید پیش از تخفیف و هشدارها</summary>
        <div className="max-h-96 space-y-3 overflow-auto">
          {review.preview.results.map(r => <section key={r.contractId} className="space-y-2 border-t pt-2">
            <strong>قرارداد {fmt(r.contractNumber)} {r.reason}</strong>
            {r.warnings.map(w => <p key={w}>{w}</p>)}
            {r.errors.map((e, i) => <p key={i} className="text-destructive">{e.message}</p>)}
            {r.candidates.map(c => <div key={c.key}>{review.preview.ownerNames[c.contractor]} · {period(c)}
              <ChargeLines lines={c.lines} /></div>)}
          </section>)}
        </div>
        <Button variant="outline" onClick={refresh}>تأیید پیشنهاد و بازمحاسبهٔ پیش‌نویس‌ها</Button>
      </details>}
      <div className="flex flex-wrap gap-2">
        <Button disabled={!valid.length} onClick={finalize}>صدور قطعی موارد معتبر</Button>
        <Button variant="outline" onClick={() => setReview(null)}>بازگشت</Button>
      </div>
    </fieldset>}
    {manage && !!drafts.length && <label className="block">
      <input type="checkbox" disabled={busy || !!review || !!editing} checked={drafts.every(b => selected[b._id])}
        onChange={e => {
          const next = { ...selected };
          for (const b of drafts) {
            if (e.target.checked) next[b._id] = item(b);
            else delete next[b._id];
          }
          select(next);
        }} /> انتخاب پیش‌نویس‌های همین صفحه</label>}
    {bills.map(b => <article key={b._id} className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center gap-3">
        {manage && b.status === 'draft' && <input type="checkbox" aria-label={'انتخاب قرارداد ' + b.contractNumber}
          checked={!!selected[b._id]} disabled={busy || !!review || !!editing} onChange={e => {
            const next = { ...selected };
            if (e.target.checked) next[b._id] = item(b);
            else delete next[b._id];
            select(next);
          }} />}
        <strong>قرارداد {fmt(b.contractNumber)} · {b.ownerName || b.contractor}</strong>
        <span>{states[b.status]} <bdi>{b.number}</bdi></span>
        <span className="mr-auto">{fmt(b.total)} ریال</span>
      </div>
      {editing === b._id ? <EditDraft bill={b} close={() => edit('')} saved={reset} /> : <>
        <p>سررسید <bdi>{b.dueOn}</bdi></p>
        {b.lines[0].charge && <details><summary className="cursor-pointer text-primary">مشاهدهٔ ردیف‌ها و تخفیف</summary>
          <ChargeLines lines={b.lines} /></details>}
        {manage && b.status === 'draft' && <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={busy || !!review || !!editing} onClick={() => edit(b._id)}>ویرایش پیش‌نویس</Button>
          <Button size="sm" disabled={busy || !!review || !!editing} onClick={() => validate([item(b)])}>بررسی و صدور تکی</Button>
        </div>}
        {b.status !== 'draft' && <Button variant="outline" size="sm" onClick={() => show(b._id)}>جزئیات و چاپ</Button>}
      </>}
    </article>)}
    {!editing && <Pages page={page} pages={Math.ceil(pagination.total / pagination.limit)} change={changePage} />}
    {details && <Details id={details} canCancel={false} close={() => show('')} refresh={query.reload} />}
  </main>;
}
