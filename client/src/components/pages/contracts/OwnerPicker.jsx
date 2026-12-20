import { useEffect, useState } from 'react';
import userService from '@/services/userService';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function OwnerPicker({ select, renderOwner, initialFilters }) {
  const [search, setSearch] = useState(initialFilters?.search ?? '');
  const [page, setPage] = useState(initialFilters?.page ?? 1);
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);
  const term = search.trim();
  const key = JSON.stringify([term, page, retry]);
  const current = result?.key === key ? result : null;

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const data = await userService.getUsers({
          role: 'contractor', search: term, page, limit: 6,
        }, controller.signal);
        if (!controller.signal.aborted) setResult({ ...data, key });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ error: error.message, key });
      }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [term, page, key]);

  const pages = current?.pagination?.totalPages ?? 0;
  return (
    <div className={renderOwner ? 'min-w-0 space-y-4' : 'grid h-[min(26rem,55dvh)] min-w-0 grid-rows-[auto_minmax(0,1fr)_2rem] gap-3'}>
      <Input type="search" aria-label="جست‌وجوی مالک" value={search}
        placeholder="نام، موبایل، شناسه ملی یا شماره قرارداد"
        onChange={event => { setSearch(event.target.value); setPage(1); }} />
      <div className={renderOwner ? 'space-y-2' : 'min-h-0 space-y-2 overflow-y-auto overscroll-contain [scrollbar-gutter:stable]'}>
        {!current && <p role="status" className="py-8 text-center text-muted-foreground">در حال جست‌وجو…</p>}
        {current?.error && (
          <div role="alert" className="flex items-center justify-between text-destructive">
            {current.error}
            <Button variant="outline" onClick={() => setRetry(n => n + 1)}>تلاش مجدد</Button>
          </div>
        )}
        {current?.users?.length === 0 && <p role="status" className="py-8 text-center text-muted-foreground">مالکی پیدا نشد.</p>}
        {current?.users?.map(user => renderOwner ? renderOwner(user, { search, page }) : (
          <button key={user._id} type="button" disabled={!user.canAddContract}
            onClick={() => select({ id: user._id, name: user.name, phoneNumber: user.phoneNumber })}
            className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-right enabled:hover:bg-muted disabled:opacity-60">
            <span className="font-medium">{user.name}</span>
            <span dir="ltr">{user.phoneNumber}</span>
            {user.canAddContract
              ? <span className="text-xs text-primary">انتخاب</span>
              : <span className="text-xs">افزودن قرارداد برای این مالک ممکن نیست</span>}
          </button>
        ))}
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-between">
          <Button size="sm" variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>قبلی</Button>
          <span>صفحه {page.toLocaleString('fa-IR')} از {pages.toLocaleString('fa-IR')}</span>
          <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>بعدی</Button>
        </div>
      )}
    </div>
  );
}
