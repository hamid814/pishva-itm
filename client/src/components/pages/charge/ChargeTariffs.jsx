import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import api from '@/lib/api';
import { useStore } from '@/store/store';
import { WaterDate as DateField } from '../water/WaterDate';
import { Loading, Pages } from './Shared';
import { useAction, useData } from './hooks';
import { fmt } from './charge';

export default function ChargeTariffs() {
  const permissions = useStore(s => s.user?.permissions ?? []);
  return permissions.includes('charge.tariffs.read') ? <List manage={permissions.includes('charge.tariffs.manage')} />
    : <p role="alert">مجوز مشاهدهٔ تعرفه‌ها را ندارید.</p>;
}

function List({ manage }) {
  const [filters, set] = useState({ page: 1, history: false });
  const [form, edit] = useState(null);
  const { busy, run, error } = useAction();
  const query = useData('/charge/tariffs?' + new URLSearchParams(Object.entries(filters).filter(([, v]) => v !== undefined)));
  const change = key => value => set({ ...filters, [key]: value, page: 1 });
  const update = key => value => edit({ ...form, [key]: value });
  function submit(row, remove = false) {
    if (remove && !window.confirm('تعرفه «' + row.title + '» حذف شود؟')) return;
    run(async () => {
      const { _id, __v, title, fixedAmount, ratePerSquareMeter, effectiveFrom, effectiveTo, description } = row;
      const body = remove ? { __v } : { __v, title, fixedAmount, ratePerSquareMeter, effectiveFrom, effectiveTo, description };
      const save = () => api('/charge/tariffs' + (_id ? '/' + _id : ''),
        { method: remove ? 'DELETE' : _id ? 'PATCH' : 'POST', body });
      try { await save(); }
      catch (e) {
        if (!e.data?.drafts) throw e;
        if (!window.confirm(fmt(e.data.drafts) + ' پیش‌نویس نیازمند بررسی مجدد خواهد بود. ادامه می‌دهید؟')) return;
        body.confirmDrafts = true;
        await save();
      }
      edit(null);
      set({ ...filters, page: 1 });
      query.reload();
    });
  }
  return <main className="mx-auto max-w-4xl space-y-4 text-sm" dir="rtl">
    <header className="flex items-center justify-between gap-2">
      <h1 className="text-xl font-bold">تعرفه‌های شارژ</h1>
      {manage && !form && <Button onClick={() => edit({})}>تعرفه جدید</Button>}
    </header>
    {form && <form onSubmit={e => { e.preventDefault(); submit(form); }}>
      <fieldset disabled={busy} className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-2">
        <label className="sm:col-span-2">عنوان تعرفه<Input required maxLength={150} value={form.title ?? ''}
          onChange={e => update('title')(e.target.value)} /></label>
        <DateField title="شروع اعتبار" value={form.effectiveFrom || ''} change={update('effectiveFrom')} required />
        <DateField title="پایان اعتبار (شامل این روز)" value={form.effectiveTo || ''} change={update('effectiveTo')} required />
        {Object.entries({ fixedAmount: 'مبلغ ثابت سالانه هر قرارداد', ratePerSquareMeter: 'نرخ سالانه هر مترمربع' }).map(([k, title]) =>
          <label key={k}>{title} (ریال)<Input required dir="ltr" inputMode="numeric" value={form[k] ?? ''}
            onChange={e => update(k)(e.target.value)} /></label>)}
        <label className="sm:col-span-2">شرح مصوبه<Input maxLength={2000} value={form.description ?? ''}
          onChange={e => update('description')(e.target.value)} /></label>
        <div className="flex gap-2"><Button type="submit">ذخیره تعرفه</Button>
          <Button type="button" variant="outline" onClick={() => edit(null)}>انصراف</Button></div>
      </fieldset>
    </form>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
    <div className="grid items-end gap-3 rounded-xl border bg-card p-4 sm:grid-cols-3">
      <DateField title="معتبر از" value={filters.from ?? ''} change={v => change('from')(v || undefined)} />
      <DateField title="تا" value={filters.to ?? ''} change={v => change('to')(v || undefined)} />
      <label className="py-2"><input type="checkbox" checked={filters.history}
        onChange={e => change('history')(e.target.checked)} /> سوابق و حذف‌شده‌ها</label>
    </div>
    {!query.data ? <Loading request={query} /> : <>
      {!query.data.tariffs.length && <p>تعرفه‌ای در این بازه ثبت نشده است.</p>}
      {query.data.tariffs.map(t => <article key={t._id} className="space-y-3 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap justify-between gap-2">
          <strong>{t.title} {t.deletedAt && '· حذف شده'}</strong>
          <span><bdi>{t.effectiveFrom}</bdi> تا <bdi>{t.effectiveTo}</bdi></span>
        </div>
        <p>ثابت سالانه {fmt(t.fixedAmount)} ریال · هر مترمربع {fmt(t.ratePerSquareMeter)} ریال</p>
        {t.description && <p className="break-words text-muted-foreground">{t.description}</p>}
        {!!t.history?.length && <details><summary>سوابق تغییرات</summary>{t.history.map(h =>
          <p key={h.at} className="border-t py-2">{new Date(h.at).toLocaleDateString('fa-IR')} · {h.title} ·
            <bdi>{h.effectiveFrom}</bdi> تا <bdi>{h.effectiveTo}</bdi> · ثابت {fmt(h.fixedAmount)} · متری {fmt(h.ratePerSquareMeter)}</p>)}</details>}
        {manage && !form && !t.deletedAt && <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => { edit(t); window.scrollTo(0, 0); }}>ویرایش</Button>
          <Button disabled={busy} variant="ghost" size="sm" className="text-destructive" onClick={() => submit(t, true)}>حذف</Button>
        </div>}
      </article>)}
      <Pages page={filters.page} pages={query.data.pagination.totalPages} change={page => set({ ...filters, page })} />
    </>}
  </main>;
}
