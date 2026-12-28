import { useEffect, useState } from 'react';
import { Link, useLocation, useSearch } from 'wouter';
import { canCreateContract } from './permissions';
import { Pencil, Plus, Search } from 'lucide-react';
import { useStore } from '@/store/store';
import service from '@/services/contractService';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import ContractFilters from './ContractFilters';
import Ownership from './Ownership';
import OwnerPicker from './OwnerPicker';
import ContractFields from './ContractFields';

function ContractForm({ row, editing, close, saved }) {
  const [selected, setSelected] = useState(row?.owner);
  const [values, setValues] = useState(editing ? row : {});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const { area, address, plateNumber, businessType, contractStartDate, contractEndDate, contractNumber } = values;
    const data = { area: Number(area), address, plateNumber, businessType, contractStartDate, contractEndDate };
    setBusy(true);
    setError('');
    try {
      if (editing) await service.update(row.contractNumber, data);
      else await service.create(selected.id, { ...data, contractNumber, water: values.water });
      saved(editing ? row.contractNumber : contractNumber);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const description = <>{selected ? 'مالک قرارداد ـ ' + selected.name : 'مالک قرارداد را از میان طرف‌های قرارداد انتخاب کنید.'}
            {selected?.phoneNumber && <bdi className="ms-2">{selected.phoneNumber}</bdi>}</>;
  const fields = (
    <>
        {!row && selected && (
          <Button type="button" size="sm" variant="outline" className="w-fit" disabled={busy}
            onClick={() => { setSelected(null); setValues(prev => ({ ...prev, water: undefined })); setError(''); }}>
            تغییر مالک
          </Button>
        )}
        {!selected ? <OwnerPicker select={setSelected} /> : (
          <form className="space-y-6" onSubmit={submit}>
            <ContractFields value={values} onChange={setValues} editing={editing} owner={selected.id} />
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={close} disabled={busy}>انصراف</Button>
              <Button type="submit" disabled={busy}>{busy ? 'در حال ذخیره…' : 'ذخیره قرارداد'}</Button>
            </div>
          </form>
        )}
    </>
  );

  if (!editing) return (
    <div dir="rtl" className="mx-auto grid max-w-2xl gap-4 rounded-xl border bg-background p-6 shadow-sm">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">ایجاد قرارداد</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
      </header>
      {fields}
    </div>
  );

  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) close(); }}>
      <DialogContent dir="rtl" className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>ویرایش قرارداد</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {fields}
      </DialogContent>
    </Dialog>
  );
}

export function CreateContract() {
  const [, navigate] = useLocation();
  const params = new URLSearchParams(useSearch());
  const owner = params.get('owner');
  const back = params.has('scoped') && owner ? '/contracts?owner=' + encodeURIComponent(owner) : '/contracts';
  const allowed = useStore(state => canCreateContract(state.user?.permissions));
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!allowed || !owner) return;
    const controller = new AbortController();
    service.list({ owner, page: 1 }, controller.signal).then(data => {
      if (!controller.signal.aborted) setResult({ owner, row: data.contracts.find(row => row.canAdd) });
    }).catch(err => {
      if (!controller.signal.aborted) setResult({ owner, error: err.message });
    });
    return () => controller.abort();
  }, [allowed, owner]);

  if (!allowed) return <p role="alert">مجوز ایجاد قرارداد را ندارید.</p>;
  if (owner && result?.owner !== owner) return <p>در حال دریافت اطلاعات…</p>;
  if (owner && !result.row) return <p role="alert">{result.error || 'امکان افزودن قرارداد برای این مالک وجود ندارد.'}</p>;
  return <ContractForm key={owner} row={owner ? result.row : undefined} editing={false}
    close={() => navigate(back)}
    saved={number => navigate(back, { replace: true, state: { contractNumber: String(number) } })} />;
}

const columns = [
  { key: 'contractNumber', label: 'شماره قرارداد', className: 'font-medium' },
  { key: 'owner', label: 'مالک', render: row => <Link className="text-primary underline" href={`/users/${row.owner.id}/file`}>{row.owner.name}</Link> },
  { key: 'area', label: 'مساحت (متر مربع)', render: row =>
    row.area?.toLocaleString('fa-IR', { maximumFractionDigits: 10 }) },
  { key: 'businessType', label: 'نوع فعالیت' },
  { key: 'contractStartDate', label: 'تاریخ شروع', dir: 'ltr' },
  { key: 'contractEndDate', label: 'تاریخ خاتمه', dir: 'ltr' },
  { key: 'plateNumber', label: 'پلاک' },
  { key: 'address', label: 'آدرس', className: 'max-w-60 whitespace-normal' },
];

function loadColumns(storageKey) {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(saved)) {
      const valid = columns.filter(column => saved.includes(column.key));
      if (valid.length) return valid;
    }
  } catch {
    // Invalid settings or unavailable browser storage.
  }
  return columns;
}

function ContractList({ owner, accountId }) {
  const storageKey = 'contracts-visible-columns:' + accountId;
  const [visible, setVisible] = useState(() => loadColumns(storageKey));

  function changeColumns(next) {
    setVisible(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next.map(column => column.key)));
    } catch {
      // Keep the selection for this view when storage is disabled.
    }
  }

  const canCreate = useStore(state => canCreateContract(state.user.permissions));
  const [, navigate] = useLocation();
  const create = row => navigate(row
    ? '/contracts/new?owner=' + encodeURIComponent(row.owner.id) + (owner ? '&scoped=1' : '')
    : '/contracts/new');
  const [filters, setFilters] = useState({});
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterCount = ['naturalOrLegal', 'isActive', 'contractCount'].filter(key => filters[key]).length +
    Number(!!(filters.minArea || filters.maxArea));
  const [search, setSearch] = useState(() => history.state?.contractNumber ?? '');
  const [page, setPage] = useState(1);
  const [ownership, setOwnership] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [target, setTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, refresh] = useState(0);
  const [result, setResult] = useState(null);
  const query = new URLSearchParams({ ...filters, page, owner, search: search.trim() }).toString();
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
  const scopedRow = owner ? rows.find(row => row.canAdd) : undefined;
  const pages = current?.pagination?.totalPages ?? 0;
  async function remove() {
    setDeleting(true);
    try {
      const { last } = await service.remove(target);
      setNotice('قرارداد ' + target.contractNumber + ' حذف شد.' + (last
        ? ' اکنون می‌توانید از مدیریت کاربران، نقش «طرف قرارداد» را در ویرایش این کاربر بردارید.' : ''));
      setTarget(null);
      if (page > 1 && rows.length === 1) setPage(page - 1);
      refresh(n => n + 1);
    } catch (err) {
      setDeleteError(err.message);
    } finally { setDeleting(false); }
  }
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">مدیریت قراردادها</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {owner ? 'قراردادهای مالک انتخاب‌شده' : 'اولین قرارداد هنگام ثبت نقش طرف قرارداد ایجاد می‌شود.'}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {canCreate && (!owner || scopedRow) && (
            <Button onClick={() => create(scopedRow)}>
              <Plus size={16} /> ایجاد قرارداد
            </Button>
          )}
          <Link className="text-sm text-primary underline" href={owner ? '/contracts' : '/users'}>
            {owner ? 'همه قراردادها' : 'مدیریت کاربران'}
          </Link>
        </div>
      </header>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative min-w-48 flex-1">
          <Search className="absolute right-3 top-2.5 size-4 text-muted-foreground" />
          <Input className="pr-10" type="search" aria-label="جست‌وجوی قرارداد"
            placeholder="شماره قرارداد، نام مالک، موبایل یا شناسه ملی" value={search}
            onChange={event => { setSearch(event.target.value); setPage(1); }} />
        </div>
        <Button variant="outline" aria-expanded={filtersOpen} aria-controls="contract-filters"
          onClick={() => setFiltersOpen(open => !open)}>
          فیلترها{filterCount > 0 && ' (' + filterCount.toLocaleString('fa-IR') + ')'}
        </Button>
        <details className="relative ms-auto">
          <summary className="flex h-10 cursor-pointer list-none items-center gap-2 rounded-md border px-4 text-sm">
            انتخاب ستون‌ها
            <span className="text-muted-foreground">({visible.length.toLocaleString('fa-IR')})</span>
          </summary>
          <div className="absolute left-0 top-full z-50 mt-2 w-56 space-y-3 rounded-md border bg-background p-3 shadow-lg">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">ستون‌های قابل نمایش</span>
              <button type="button" className="text-xs text-primary" onClick={() => changeColumns(columns)}>
                بازنشانی
              </button>
            </div>
            {columns.map(column => (
              <label key={column.key} className="flex cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" checked={visible.includes(column)}
                  disabled={visible.length === 1 && visible.includes(column)}
                  onChange={() => changeColumns(columns.filter(item =>
                    item === column ? !visible.includes(item) : visible.includes(item)
                  ))} />
                {column.label}
              </label>
            ))}
          </div>
        </details>
      </div>
      {filtersOpen && (
        <ContractFilters filters={filters} apply={next => {
          setFilters(next);
          setPage(1);
          setFiltersOpen(false);
        }} />
      )}
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full whitespace-nowrap text-right text-sm">
          <thead className="bg-muted/50">
            <tr>
              {visible.map(column => <th className="p-3" key={column.key}>{column.label}</th>)}
              <th className="p-3">عملیات</th>
            </tr>
          </thead>
          <tbody>
            {!rows.length && <tr><td colSpan={visible.length + 1} className="p-8 text-center">
              {!current ? 'در حال دریافت قراردادها…' : current.error || 'قراردادی پیدا نشد.'}
              {current?.error && <Button variant="outline" onClick={() => refresh(n => n + 1)}>تلاش مجدد</Button>}
            </td></tr>}
            {rows.map(row => (
              <tr key={row.contractNumber} className="border-t hover:bg-muted/30">
                {visible.map(column => (
                  <td key={column.key} dir={column.dir} className={'p-3 ' + (column.className ?? '')}>
                    {column.render ? column.render(row) : row[column.key] || '—'}
                  </td>
                ))}
                <td className="p-3">
                  {!row.embedded && <Button size="sm" variant="outline" onClick={() => setOwnership(row)}>مالکیت</Button>}
                  {row.canEdit && <Button variant="ghost" size="sm" onClick={() => setDialog({ row, editing: true })}>
                    <Pencil size={15} /> ویرایش
                  </Button>}
                  {row.canAdd && <Button variant="outline" size="sm" onClick={() => create(row)}>
                    <Plus size={15} /> افزودن برای این مالک
                  </Button>}
                  {row.canDelete && <Button variant="ghost" size="sm" className="text-destructive"
                    onClick={() => { setNotice(''); setDeleteError(''); setTarget(row); }}>حذف قرارداد</Button>}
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
      {notice && <p role="status">{notice}</p>}
      {ownership && <Ownership row={ownership} close={() => setOwnership(null)} saved={message => {
        setOwnership(null); setNotice(message); refresh(n => n + 1);
      }} />}
      {target && <Dialog open onOpenChange={open => { if (!open && !deleting) setTarget(null); }}>
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>حذف قرارداد {target.contractNumber}</DialogTitle>
            <DialogDescription>قرارداد متعلق به {target.owner.name} در صورت نداشتن سوابق وابسته حذف می‌شود. حساب کاربر و نقش‌های او باقی می‌مانند.</DialogDescription>
          </DialogHeader>
          {deleteError ? <p role="alert" className="text-destructive">{deleteError}</p> :
            <Button disabled={deleting} variant="destructive" onClick={remove}>تأیید حذف قرارداد</Button>}
          <Button disabled={deleting} variant="outline" onClick={() => setTarget(null)}>{deleteError ? 'بستن' : 'انصراف'}</Button>
        </DialogContent>
      </Dialog>}
      {dialog && <ContractForm {...dialog} close={() => setDialog(null)} saved={() => {
        refresh(n => n + 1);
        setDialog(null);
      }} />}
    </div>
  );
}

export default function Contracts() {
  const owner = new URLSearchParams(useSearch()).get('owner') ?? '';
  const account = useStore(state => state.user);
  if (!account?.permissions?.includes('users.read')) return <p role="alert">مجوز مشاهده قراردادها را ندارید.</p>;
  return <ContractList key={account.id + ':' + owner} accountId={account.id} owner={owner} />;
}
