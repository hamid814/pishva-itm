import { useState } from 'react';
import { Link } from 'wouter';
import { TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { useStore } from '@/store/store';
import service from '@/services/waterService';
import { fa, numbers, selectClass, useRequest } from './water';
import { ConsumptionAverages } from './Readings';
import { StoredPhoto } from './MeterPhoto';

const states = { pending: 'در انتظار بررسی', confirmed: 'تأیید شده', dismissed: 'رد شده', all: 'همه وضعیت‌ها' };
const kinds = { all: 'همه هشدارها', high: 'افزایش مصرف', low: 'کاهش مصرف', zero: 'مصرف صفر' };

function title(row) {
  const branch = row.subscription;
  if (!branch) return 'انشعاب نامشخص';
  return (branch.contracts[0]?.user?.name || 'بدون نام') + ' · قرارداد ' + numbers(branch);
}

function Review({ row, canReview, close, saved }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { review, assessment } = row;
  async function submit(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      await service.review(row._id, fields);
      saved();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) close(); }}>
      <DialogContent dir="rtl" className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>بررسی هشدار مصرف آب</DialogTitle>
          <DialogDescription>{title(row)}</DialogDescription>
        </DialogHeader>
        <div className="space-y-1">
          <p>قرائت <bdi>{row.readingDate}</bdi> · {row.createdBy?.name} · عدد کنتور {fa(row.value)}</p>
          <p>{row.subscription?.street?.name} {row.subscription?.meterSerialNumber && ' · سریال ' + row.subscription.meterSerialNumber}</p>
          <p className="break-words">{row.description}</p>
        </div>
        <StoredPhoto id={row.subscription?._id} reading={row} />
        <div className="space-y-1 rounded-xl bg-amber-500/10 p-3">
          <p className="font-medium">{fa(assessment.consumption)} مترمکعب در {fa(assessment.days)} روز · روزانه {fa(assessment.daily)} مترمکعب</p>
          <p>{row.warning}</p>
        </div>
        <div className="space-y-2">
          <p>مبنای مقایسه هنگام ثبت · آستانه {fa(assessment.threshold)}٪</p>
          <ConsumptionAverages row={assessment.baseline ?? {}} />
        </div>
        {review ? <div className="space-y-1 rounded-lg border p-3">
          <strong>{states[review.decision]}</strong>
          <p>{review.reviewedBy?.name} · {new Date(review.reviewedAt).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' })}</p>
          <p className="break-words">{review.note}</p>
        </div> : canReview && <form onSubmit={submit} className="space-y-3">
          <label className="block">نتیجه بررسی
            <select name="decision" className={selectClass} required defaultValue="">
              <option value="">انتخاب کنید</option>
              <option value="confirmed">تأیید مورد مشکوک</option>
              <option value="dismissed">رد هشدار</option>
            </select>
          </label>
          <label className="block">یادداشت بررسی
            <textarea name="note" rows={2} maxLength={1000} className="w-full rounded-lg border bg-background p-2" />
          </label>
          <p className="text-xs text-muted-foreground">نتیجه نهایی است و عدد قرائت را تغییر نمی‌دهد.</p>
          {error && <p role="alert" className="text-destructive">{error}</p>}
          <Button type="submit" disabled={busy}>{busy ? 'در حال ثبت…' : 'ثبت نتیجه'}</Button>
        </form>}
      </DialogContent>
    </Dialog>
  );
}

export default function Anomalies() {
  const permissions = useStore(state => state.user?.permissions);
  return permissions?.includes('water.anomalies.read')
    ? <List canReview={permissions.includes('water.anomalies.review')} />
    : <p role="alert">اجازه مشاهده موارد مشکوک را ندارید.</p>;
}

function List({ canReview }) {
  const [filters, setFilters] = useState({ state: 'pending', kind: 'all', page: 1 });
  const [selected, setSelected] = useState(null);
  const [notice, setNotice] = useState('');
  const { data, error, reload } = useRequest(service.anomalies, filters);
  const pages = data?.pagination.totalPages;
  function change(patch) {
    setNotice('');
    setFilters({ ...filters, page: 1, ...patch });
  }
  function filter(key, options, label) {
    return <select className={selectClass} aria-label={label} value={filters[key]} onChange={e => change({ [key]: e.target.value })}>
      {Object.entries(options).map(([value, text]) => <option value={value} key={value}>{text}</option>)}
    </select>;
  }
  return (
    <div className="space-y-4 text-sm">
      <Link href="/water/subscriptions" className="text-primary hover:underline">بازگشت به انشعاب‌ها</Link>
      <h1 className="flex items-center gap-2 text-xl font-bold"><TriangleAlert className="text-amber-600" />موارد مشکوک مصرف آب</h1>
      <div className="grid gap-2 rounded-xl border bg-card p-3 sm:grid-cols-[1fr_1fr_auto]">
        {filter('state', states, 'وضعیت بررسی')}
        {filter('kind', kinds, 'نوع هشدار')}
        <Button variant="outline" onClick={() => change({})}>به‌روزرسانی</Button>
      </div>
      {notice && <p role="status">{notice}</p>}
      {error ? <p role="alert">{error}</p> : !data ? <p>در حال دریافت هشدارها…</p> : <>
        <p className="text-muted-foreground">{fa(data.pagination.total)} مورد</p>
        {!data.anomalies.length && <p className="rounded-xl border border-dashed p-10 text-center">موردی با این فیلترها پیدا نشد.</p>}
        <ul className="space-y-3">
          {data.anomalies.map(row => <li key={row._id} className="flex flex-wrap items-center gap-4 rounded-xl border bg-card p-4">
            <div className="min-w-0 flex-1 basis-64 space-y-2">
              <h2 className="font-semibold">{title(row)}</h2>
              <p className="text-xs text-muted-foreground"><bdi>{row.readingDate}</bdi> · {row.subscription?.street?.name} · روزانه {fa(row.assessment.daily)} مترمکعب</p>
              <p>{row.warning}</p>
            </div>
            <span className="rounded-full bg-muted px-3 py-1 text-xs">{states[row.review?.decision || 'pending']}</span>
            <Button variant="outline" onClick={() => setSelected(row)}>{!row.review && canReview ? 'بررسی' : 'جزئیات'}</Button>
          </li>)}
        </ul>
        {(pages > 1 || filters.page > 1) && <footer className="flex items-center justify-center gap-3">
          <Button variant="outline" disabled={filters.page === 1} onClick={() => change({ page: filters.page - 1 })}>قبلی</Button>
          {fa(filters.page)} از {fa(pages)}
          <Button variant="outline" disabled={filters.page >= pages} onClick={() => change({ page: filters.page + 1 })}>بعدی</Button>
        </footer>}
      </>}
      {selected && <Review row={selected} canReview={canReview} close={() => setSelected(null)} saved={() => {
        setSelected(null);
        if (filters.state === 'pending' && data.anomalies.length === 1 && filters.page > 1) change({ page: filters.page - 1 });
        else reload();
        setNotice('نتیجه بررسی ثبت شد.');
      }} />}
    </div>
  );
}
