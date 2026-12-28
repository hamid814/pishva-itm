import { useState } from 'react';
import { Link } from 'wouter';
import { useStore } from '@/store/store';
import { selectClass } from '../water/water';
import { Loading, Pages } from '../charge/Shared';
import { useData } from '../charge/hooks';
import { canIssue, fmt, statusName } from '../charge/charge';

export default function BillBatches({ reports = false }) {
  const permissions = useStore(s => s.user?.permissions);
  return permissions?.includes('bills.read') ? <List reports={reports} issue={canIssue(permissions)} />
    : <p role="alert">مجوز مشاهدهٔ قبوض ندارید.</p>;
}

function List({ reports, issue }) {
  const [filters, set] = useState({ type: reports ? 'charge' : '', status: '', page: 1 });
  const query = useData('/bill-batches?' + new URLSearchParams(filters));
  const { batches, pagination, stats } = query.data ?? {};
  const change = e => set({ ...filters, [e.target.name]: e.target.value, page: 1 });
  return <main dir="rtl" className="mx-auto max-w-5xl space-y-4 text-sm">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-xl font-bold">{reports ? 'داشبورد و گزارش عملیات شارژ' : 'عملیات صدور گروهی'}</h1>
      {issue && <Link className="rounded-lg bg-primary px-4 py-2 text-primary-foreground" href="/charge/billing">صدور شارژ</Link>}
    </header>
    <div className="flex gap-3 rounded-xl border bg-card p-3">
      {!reports && <select aria-label="نوع عملیات" name="type" className={selectClass} value={filters.type} onChange={change}>
        <option value="">همهٔ خدمات</option><option value="charge">شارژ</option><option value="water">آب</option>
      </select>}
      <select aria-label="وضعیت" name="status" className={selectClass} value={filters.status} onChange={change}>
        <option value="">همهٔ وضعیت‌ها</option>
        {Object.entries(statusName).map(([v, name]) => <option key={v} value={v}>{name}</option>)}
      </select>
    </div>
    {!batches ? <Loading request={query} /> : <>
      {reports && <section className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-3">
        <h2 className="font-bold sm:col-span-3">خلاصهٔ همهٔ عملیات فیلترشده · {fmt(pagination.total)}</h2>
        {Object.entries({ issuedTotal: 'صدور معتبر (ریال)', drafts: 'پیش‌نویس', errors: 'خطا' }).map(([k, title]) =>
          <div className="rounded-lg bg-muted/50 p-3" key={k}>{title}
            <strong className="mt-1 block text-lg">{fmt(stats?.[k] ?? 0)}</strong></div>)}
      </section>}
      {!batches.length && <p className="rounded-xl border p-6 text-center">عملیاتی برای این فیلتر ثبت نشده است.</p>}
      {batches.map(b => <Link key={b._id} href={'/bill-batches/' + b._id}
        className="block space-y-3 rounded-xl border bg-card p-4 hover:border-primary">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong>{b.title}</strong><span className="rounded-full bg-muted px-3 py-1">{statusName[b.status]}</span>
        </div>
        <p className="text-muted-foreground">{b.type === 'charge' ? 'شارژ' : 'آب'} · {new Date(b.createdAt).toLocaleDateString('fa-IR')}
          {' · '}{fmt(b.contractIds?.length ?? b.subscriptionIds?.length)} {b.type === 'charge' ? 'قرارداد' : 'انشعاب'}</p>
        {b.type === 'charge' && <p>{fmt((b.counts?.issued ?? 0) + (b.counts?.drafts ?? 0))} کاندیدا · {fmt(b.counts?.cancelled)} باطل · صدور {fmt(b.counts?.issuedTotal)} ریال · پیش‌نویس {fmt(b.counts?.draftTotal)} ریال</p>}
        <div className="flex flex-wrap gap-4"><span>{fmt((b.counts?.issued ?? 0) - (b.counts?.cancelled ?? 0))} صدور معتبر</span>
          <span>{fmt(b.counts?.drafts)} پیش‌نویس</span><span>{fmt(b.counts?.errors)} خطا</span>
          <span className="mr-auto text-primary">جزئیات و ادامه ←</span></div>
      </Link>)}
      <Pages page={filters.page} pages={Math.ceil(pagination.total / pagination.limit)} change={page => set({ ...filters, page })} />
    </>}
  </main>;
}
