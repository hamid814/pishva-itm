import { useEffect, useState } from 'react';
import { Link, useSearch } from 'wouter';
import { Pencil, Plus, Search } from 'lucide-react';
import { useStore } from '@/store/store';
import service from '@/services/contractService';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import ContractFields from './ContractFields';

function ContractDialog({ row, editing, close, saved }) {
  const [values, setValues] = useState(editing ? row : {});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const { area, address, plateNumber, businessType, contractStartDate, contractNumber } = values;
    const data = { area: Number(area), address, plateNumber, businessType, contractStartDate };
    setBusy(true);
    setError('');
    try {
      if (editing) await service.update(row.contractNumber, data);
      else await service.create(row.owner.id, { ...data, contractNumber });
      saved(editing ? row.contractNumber : contractNumber);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) close(); }}>
      <DialogContent dir="rtl" className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{editing ? 'ویرایش قرارداد' : 'افزودن قرارداد'}</DialogTitle>
          <DialogDescription>مالک قرارداد ـ {row.owner.name}</DialogDescription>
        </DialogHeader>
        <form className="space-y-6" onSubmit={submit}>
          <ContractFields value={values} onChange={setValues} editing={editing} />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={close} disabled={busy}>انصراف</Button>
            <Button type="submit" disabled={busy}>{busy ? 'در حال ذخیره…' : 'ذخیره قرارداد'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ContractList({ owner }) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState(null);
  const [revision, refresh] = useState(0);
  const [result, setResult] = useState(null);
  const query = new URLSearchParams({ page, owner, search: search.trim() }).toString();
  const key = query + ':' + revision;
  const current = result?.key === key ? result : null;

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const data = await service.list(query, controller.signal);
        if (!controller.signal.aborted) setResult({ ...data, key });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ error: error.message, key });
      }
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [key, query]);

  const rows = current?.contracts ?? [];
  const pages = current?.pagination?.totalPages ?? 0;
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">مدیریت قراردادها</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {owner ? 'قراردادهای مالک انتخاب‌شده' : 'اولین قرارداد هنگام ثبت نقش پیمانکار ایجاد می‌شود.'}
          </p>
        </div>
        <Link className="text-sm text-primary underline" href={owner ? '/contracts' : '/users'}>
          {owner ? 'همه قراردادها' : 'مدیریت کاربران'}
        </Link>
      </header>
      <div className="relative">
        <Search className="absolute right-3 top-2.5 size-4 text-muted-foreground" />
        <Input className="pr-10" type="search" aria-label="جست‌وجوی قرارداد"
          placeholder="شماره قرارداد، نام مالک، موبایل یا شناسه ملی" value={search}
          onChange={event => { setSearch(event.target.value); setPage(1); }} />
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full whitespace-nowrap text-right text-sm">
          <thead className="bg-muted/50">
            <tr>{['شماره قرارداد', 'مالک', 'مساحت (متر مربع)', 'نوع فعالیت', 'تاریخ شروع', 'پلاک', 'آدرس', 'عملیات']
              .map(title => <th className="p-3" key={title}>{title}</th>)}</tr>
          </thead>
          <tbody>
            {!rows.length && <tr><td colSpan={8} className="p-8 text-center">
              {!current ? 'در حال دریافت قراردادها…' : current.error || 'قراردادی پیدا نشد.'}
              {current?.error && <Button variant="outline" onClick={() => refresh(n => n + 1)}>تلاش مجدد</Button>}
            </td></tr>}
            {rows.map(row => (
              <tr key={row.contractNumber} className="border-t hover:bg-muted/30">
                <td className="p-3 font-medium">{row.contractNumber}</td>
                <td className="p-3">{row.owner.name}</td>
                <td className="p-3">{row.area?.toLocaleString('fa-IR', { maximumFractionDigits: 10 })}</td>
                <td className="p-3">{row.businessType || '—'}</td>
                <td className="p-3" dir="ltr">{row.contractStartDate || '—'}</td>
                <td className="p-3">{row.plateNumber || '—'}</td>
                <td className="max-w-60 whitespace-normal p-3">{row.address || '—'}</td>
                <td className="p-3">
                  {row.canEdit && <Button variant="ghost" size="sm" onClick={() => setDialog({ row, editing: true })}>
                    <Pencil size={15} /> ویرایش
                  </Button>}
                  {row.canAdd && <Button variant="outline" size="sm" onClick={() => setDialog({ row, editing: false })}>
                    <Plus size={15} /> افزودن برای این مالک
                  </Button>}
                  {!row.canEdit && '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <footer className="flex items-center justify-between text-sm">
        <Button variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>قبلی</Button>
        <span>{current?.pagination && `${current.pagination.total} قرارداد · صفحه ${page} از ${pages || 1}`}</span>
        <Button variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>بعدی</Button>
      </footer>
      {dialog && <ContractDialog {...dialog} close={() => setDialog(null)} saved={number => {
        if (!dialog.editing) { setSearch(String(number)); setPage(1); }
        refresh(n => n + 1);
        setDialog(null);
      }} />}
    </div>
  );
}

export default function Contracts() {
  const owner = new URLSearchParams(useSearch()).get('owner') ?? '';
  const allowed = useStore(state => state.user?.permissions?.includes('users.read'));
  if (!allowed) return <p role="alert">مجوز مشاهده قراردادها را ندارید.</p>;
  return <ContractList key={owner} owner={owner} />;
}
