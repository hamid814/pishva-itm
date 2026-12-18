import { useEffect, useState } from 'react';
import { Link, useLocation, useSearch } from 'wouter';
import { Droplets, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { useStore } from '@/store/store';
import { isSuperuser } from '@/lib/isSuperuser';
import service from '@/services/waterService';
import { types, statuses, connections, selectClass, fa, numbers, size, useRequest } from './water';
import SubscriptionDialog from './SubscriptionDialog';
import ReadingOrderDialog from './ReadingOrderDialog';

const streetsRequest = (_, signal) => service.streets(signal);

export function CreateSubscription() {
  const permissions = useStore(state => state.user?.permissions ?? []);
  return permissions.includes('water.subscriptions.read') && permissions.includes('water.subscriptions.create')
    ? <NewSubscription />
    : <p role="alert">مجوز ایجاد انشعاب را ندارید.</p>;
}

function NewSubscription() {
  const [, navigate] = useLocation();
  const streets = useRequest(streetsRequest);
  if (streets.error) return <p role="alert">{streets.error} <Button variant="link" onClick={streets.reload}>دریافت مجدد خیابان‌ها</Button></p>;
  if (!streets.data) return <p>در حال دریافت اطلاعات…</p>;
  return <SubscriptionDialog streets={streets.data.streets}
    close={() => navigate('/water/subscriptions')}
    saved={message => navigate('/water/subscriptions', { replace: true, state: { subscriptionNotice: message } })} />;
}

export default function Subscriptions() {
  const permissions = useStore(state => state.user?.permissions ?? []);
  return permissions.includes('water.subscriptions.read')
    ? <List files={permissions.includes('users.read')} can={action => permissions.includes('water.subscriptions.' + action)} />
    : <p role="alert">اجازه مشاهده انشعاب‌ها را ندارید.</p>;
}

function List({ can, files }) {
  const superuser = useStore(({ user }) => isSuperuser(user));
  const [target, setTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [, navigate] = useLocation();
  const action = new URLSearchParams(useSearch()).get('action');
  const [filters, setFilters] = useState({ page: 1 });
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState(null);
  const [ordering, setOrdering] = useState(false);
  const [notice, setNotice] = useState(() => history.state?.subscriptionNotice ?? '');
  const streets = useRequest(streetsRequest);
  const { data, error, reload } = useRequest(service.list, filters);
  useEffect(() => {
    if (!streets.data || action !== 'order' || !can('update')) return;
    setOrdering(true);
    setNotice('');
    navigate('/water/subscriptions', { replace: true });
  }, [action, streets.data, can, navigate]);

  const pagination = data?.pagination;
  async function removeSubscription() {
    setDeleting(true);
    try {
      await service.deleteSubscription(target._id, target.updatedAt);
      setNotice('انشعاب قرارداد ' + numbers(target) + ' حذف شد.');
      setTarget(null);
      if (filters.page > 1 && data.subscriptions.length === 1) change('page', filters.page - 1);
      else reload();
    } catch (err) {
      setDeleteError(err.message);
      reload();
    } finally { setDeleting(false); }
  }
  const change = (key, value) => setFilters(prev => ({ ...prev, page: 1, [key]: value }));
  const filter = (key, label, options) => (
    <select aria-label={label} className={selectClass} value={filters[key] || ''}
      onChange={e => change(key, e.target.value)}>
      <option value="">{label}</option>
      {Object.entries(options).map(([id, title]) => <option key={id} value={id}>{title}</option>)}
    </select>
  );
  function open(row) {
    setNotice('');
    setDialog(row);
  }
  return (
    <div className="space-y-5 text-sm">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold"><Droplets className="text-sky-600" />انشعاب‌های آب</h1>
          <p className="mt-2 text-muted-foreground">مرتب‌شده بر اساس مسیر بازدید خیابان‌ها و ترتیب قرائت</p>
        </div>
      </header>
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <form className="flex gap-2" onSubmit={e => { e.preventDefault(); change('search', search.trim()); }}>
          <Input aria-label="جست‌وجوی انشعاب" placeholder="نام طرف قرارداد، شماره قرارداد، پلاک یا سریال کنتور"
            maxLength={150} value={search} onChange={e => setSearch(e.target.value)} />
          <Button type="submit" size="lg"><Search />جست‌وجو</Button>
        </form>
        <div className="grid gap-2 grid-cols-2 lg:grid-cols-[repeat(4,1fr)_auto]">
          {filter('street', 'همه خیابان‌ها', Object.fromEntries((streets.data?.streets ?? []).map(s => [s._id, s.name])))}
          {filter('meterType', 'نوع کنتور', types)}
          {filter('meterStatus', 'وضعیت کنتور', statuses)}
          {filter('connectionStatus', 'وضعیت آب', connections)}
          <Button variant="ghost" onClick={() => { setSearch(''); setFilters({ page: 1 }); }}>پاک کردن فیلترها</Button>
        </div>
        {streets.error && <p role="alert">{streets.error} <Button variant="link" onClick={streets.reload}>دریافت مجدد خیابان‌ها</Button></p>}
      </section>
      {notice && <p role="status" className="text-emerald-700 dark:text-emerald-400">{notice}</p>}
      {error ? <p role="alert">{error} <Button variant="link" onClick={reload}>تلاش مجدد</Button></p>
        : !data ? <p role="status">در حال دریافت انشعاب‌ها…</p>
        : !data.subscriptions.length ? <p className="rounded-xl border border-dashed p-10 text-center">انشعابی پیدا نشد.</p>
        : <section className="overflow-hidden rounded-xl border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-right [&_td]:p-3 [&_th]:p-3">
              <thead className="bg-muted text-xs text-muted-foreground"><tr>
                {['طرف قرارداد و قرارداد', 'خیابان و ترتیب', 'قطر', 'کنتور', 'وضعیت آب', 'آخرین قرائت', 'عملیات'].map(title =>
                  <th key={title}>{title}</th>)}
              </tr></thead>
              <tbody className="divide-y">
                {data.subscriptions.map(row => (
                  <tr key={row._id} className="hover:bg-muted/40">
                    <td>{files && row.owner ? <Link className="text-primary underline" href={`/users/${row.owner._id}/file`}>{row.owner.name}</Link>
                      : <button className="font-medium hover:underline" onClick={() => open(row)}>{row.owner?.name || 'بدون نام'}</button>}
                      <div className="mt-1 text-xs text-muted-foreground">{numbers(row)}</div></td>
                    <td>{row.street?.name} · {fa(row.readingOrder)}</td>
                    <td>{size(row.branchSize)}</td>
                    <td>{types[row.meterType] || 'بدون کنتور'}<div className="text-xs text-muted-foreground">{statuses[row.latestMeterStatus] || '—'}</div></td>
                    <td><span className={'rounded-full px-2 py-1 text-xs ' + (row.connectionStatus === 'connected'
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : row.connectionStatus ? 'bg-red-500/10 text-destructive' : 'bg-muted')}>
                      {connections[row.connectionStatus] || 'ثبت نشده'}</span></td>
                    <td>{fa(row.latestReading)}<div className="text-xs text-muted-foreground">
                      {row.latestReadingAt && new Date(row.latestReadingAt).toLocaleDateString('fa-IR')}</div></td>
                    <td><Button variant="outline" size="sm" onClick={() => open(row)}>جزئیات</Button>
                      {superuser && can('delete') && <Button variant="ghost" size="sm" className="text-destructive"
                        onClick={() => { setTarget(row); setDeleteError(''); setNotice(''); }}>حذف انشعاب</Button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <footer className="flex flex-wrap items-center gap-3 border-t p-3">
            <span className="me-auto">{fa(pagination.total)} انشعاب</span>
            <Button variant="outline" disabled={filters.page <= 1} onClick={() => change('page', filters.page - 1)}>قبلی</Button>
            {fa(filters.page)} از {fa(pagination.totalPages)}
            <Button variant="outline" disabled={filters.page >= pagination.totalPages} onClick={() => change('page', filters.page + 1)}>بعدی</Button>
          </footer>
        </section>}
      {target && <Dialog open onOpenChange={open => { if (!open && !deleting) setTarget(null); }}>
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>حذف انشعاب آب {target.owner?.name}</DialogTitle>
            <DialogDescription>این انشعاب از همه قراردادهای زیر جدا می‌شود. قراردادها باقی می‌مانند.</DialogDescription>
          </DialogHeader>
          <p>شماره قراردادها · {numbers(target)}</p>
          <p>خیابان {target.street?.name} · ترتیب بازدید {fa(target.readingOrder)}</p>
          {deleteError ? <p role="alert" className="text-destructive">{deleteError}</p> :
            <Button disabled={deleting} variant="destructive" onClick={removeSubscription}>تأیید حذف انشعاب</Button>}
          <Button disabled={deleting} variant="outline" onClick={() => setTarget(null)}>{deleteError ? 'بستن' : 'انصراف'}</Button>
        </DialogContent>
      </Dialog>}
      {ordering && <ReadingOrderDialog streets={streets.data.streets} initial={filters.street}
        close={() => setOrdering(false)} saved={() => {
          setOrdering(false);
          setNotice('ترتیب بازدید ذخیره شد.');
          reload();
        }} />}
      {dialog && <SubscriptionDialog id={dialog._id} streets={streets.data?.streets} can={can}
        close={() => setDialog(null)} saved={message => { reload(); setNotice(message); }} />}
    </div>
  );
}
