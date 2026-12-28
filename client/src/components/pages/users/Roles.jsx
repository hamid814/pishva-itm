import { useEffect, useState } from 'react';
import { Plus, ShieldCheck } from 'lucide-react';
import api from '@/lib/api';
import { useStore } from '@/store/store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const modules = {
  tax: 'سامانه مؤدیان',
  contracts: 'قراردادها',
  companyAccounts: 'حساب‌های شرکت',
  users: 'کاربران', contractors: 'طرف‌های قرارداد', 'water.subscriptions': 'اشتراک آب',
  'water.readings': 'قرائت', 'water.anomalies': 'مغایرت‌ها',
  'charge.billing': 'صدور شارژ',
  'charge.tariffs': 'تعرفه شارژ',
  'water.tariffs': 'تعرفه آب', 'water.settings': 'تنظیمات آب', bills: 'قبوض',
};
const columns = { read: 'مشاهده', create: 'ایجاد', update: 'ویرایش' };
const manageColumn = { 'charge.tariffs': 'create', 'water.tariffs': 'create', 'water.settings': 'update' };
const extra = {
  products: 'مدیریت خدمات مالیاتی', batch: 'کارتابل و آزمون گروهی',
  delete: 'حذف انشعاب',
  'events.create': 'ثبت رویداد', 'connection.update': 'تغییر اتصال',
  updateOwn: 'ویرایش قرائت خود', estimate: 'برآورد', review: 'بررسی',
  manage: 'مدیریت', autoCreate: 'صدور خودکار', cancel: 'ابطال',
};
const blank = { code: '', name: '', permissions: [], isActive: true };

export default function Roles() {
  const user = useStore(s => s.user);
  const allowed = user?.roles.includes('superuser') &&
    user.roleOptions.some(r => r.code === 'superuser' && r.isActive);
  const [catalog, setCatalog] = useState(null);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!allowed) return;
    let ignore = false;
    api('/roles', { cache: 'no-store' }).then(data => {
      if (ignore) return;
      setCatalog(data);
      setDraft(data.roles.find(r => r.code !== 'superuser') ?? blank);
    }).catch(e => { if (!ignore) setError(e.message); });
    return () => { ignore = true; };
  }, [allowed]);

  if (!allowed) return <p>مدیریت نقش‌ها فقط برای سوپریوزر مجاز است.</p>;
  if (!draft) return <p role="status">{error || 'در حال دریافت نقش‌ها…'}</p>;
  const locked = draft.code === 'superuser' && !!draft._id;
  const original = catalog.roles.find(r => r._id === draft._id) ?? blank;
  const dirty = draft !== original;

  function select(role) {
    if (dirty && !window.confirm('تغییرات ذخیره نشده کنار گذاشته شود؟')) return;
    setDraft(role);
    setSaved(false);
    setError('');
  }

  function change(patch) {
    setSaved(false);
    setDraft({ ...draft, ...patch });
  }

  async function save(event) {
    event.preventDefault();
    if (draft.count && !window.confirm('این تغییر روی ' + draft.count + ' کاربر اثر می‌گذارد. ذخیره شود؟')) return;
    setBusy(true);
    setError('');
    try {
      const { name, code, permissions, isActive, updatedAt } = draft;
      const result = await api(draft._id ? '/roles/' + draft._id : '/roles', {
        method: draft._id ? 'PUT' : 'POST',
        body: { name, code, permissions, isActive, updatedAt },
      });
      const role = { ...result.role, count: draft.count ?? 0 };
      const roles = draft._id ? catalog.roles.map(r => r._id === role._id ? role : r)
        : [...catalog.roles, role];
      setCatalog({ ...catalog, roles });
      setDraft(role);
      setSaved(true);
      useStore.setState(s => ({ user: { ...s.user,
        roleOptions: roles.map(({ code, name, isActive }) => ({ code, name, isActive })),
      } }));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function checkbox(key, label) {
    const checked = draft.permissions.includes(key);
    return <label key={key} className="inline-flex items-center gap-2 py-1" title={key}>
      <input type="checkbox" className="size-4 accent-blue-600" aria-label={key}
        disabled={key === 'water.subscriptions.delete' || (!key.startsWith('tax.') && !user.permissions.includes(key))} checked={checked}
        onChange={() => change({ permissions: checked
          ? draft.permissions.filter(p => p !== key) : [...draft.permissions, key] })} />
      {key === 'contracts.delete' ? 'حذف قرارداد' : key === 'contracts.transfer' ? 'انتقال مالکیت قرارداد' : label}
    </label>;
  }

  return <section dir="rtl" className="space-y-5 p-4 text-sm">
    <header className="flex items-center justify-between gap-2">
      <h1 className="flex items-center gap-2 text-lg font-bold"><ShieldCheck />نقش‌ها و دسترسی‌ها</h1>
      <Button disabled={busy} onClick={() => select(blank)}><Plus />نقش جدید</Button>
    </header>
    <div className="grid items-start gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="grid max-h-64 gap-1 overflow-auto rounded-xl border bg-card p-2 lg:max-h-[75vh]">
        {catalog.roles.map(r => <button key={r._id} disabled={busy} onClick={() => select(r)}
          aria-pressed={draft._id === r._id}
          className="flex items-center justify-between gap-2 rounded-lg p-3 text-right hover:bg-muted aria-pressed:bg-primary aria-pressed:text-primary-foreground">
          <span className="break-all">{r.name} {!r.isActive && '· غیرفعال'}</span>
          <span className="shrink-0 text-xs">{r.count.toLocaleString('fa-IR')} کاربر</span>
        </button>)}
      </aside>
      <form onSubmit={save} className="min-w-0 space-y-4 rounded-xl border bg-card p-4">
        <fieldset disabled={busy || locked} className="min-w-0 space-y-5">
          <div className="grid items-end gap-4 sm:grid-cols-[1fr_1fr_auto]">
            <label className="grid gap-2">نام نقش
              <Input required maxLength={100} value={draft.name} onChange={e => change({ name: e.target.value })} />
            </label>
            <label className="grid gap-2">کد ثابت نقش
              <Input dir="ltr" required placeholder="example_role" pattern="[a-z][a-z0-9_\-]*"
                maxLength={64} disabled={!!draft._id} value={draft.code}
                onChange={e => change({ code: e.target.value.toLowerCase() })} />
            </label>
            <label className="flex items-center gap-2 py-2">
              <input type="checkbox" checked={draft.isActive} onChange={e => change({ isActive: e.target.checked })} />
              نقش فعال
            </label>
          </div>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[510px] text-center">
              <thead className="bg-muted"><tr>
                {['بخش', ...Object.values(columns), 'سایر مجوزها'].map(h => <th className="p-3" key={h}>{h}</th>)}
              </tr></thead>
              <tbody>{Object.entries(modules).map(([prefix, title]) => {
                const rowActions = Object.keys(columns).map(a =>
                  manageColumn[prefix] === a ? 'manage' : a);
                const actions = catalog.permissions.filter(p => p.startsWith(prefix + '.'))
                  .map(p => p.slice(prefix.length + 1));
                return <tr key={prefix} className="border-t">
                  <th scope="row" className="p-3 text-right font-medium">{title}</th>
                  {rowActions.map(a => <td key={a}>
                    {actions.includes(a) ? checkbox(prefix + '.' + a) : '—'}
                  </td>)}
                  <td className="flex flex-wrap gap-x-4 p-2 text-xs">
                    {actions.filter(a => !rowActions.includes(a)).map(a => checkbox(prefix + '.' + a, extra[a] ?? a))}
                  </td>
                </tr>;
              })}</tbody>
            </table>
          </div>
        </fieldset>
        <p className="text-xs leading-6 text-muted-foreground">برای دسترسی به مؤدیان، مشاهده را هم فعال کنید. ویرایش برای تغییر وضعیت سپیدار است. تنظیمات اتصال فقط در اختیار سوپریوزر است.</p>
        <p className="text-xs leading-6 text-muted-foreground">
          {locked ? 'نقش سوپریوزر فقط خواندنی است.' : 'غیرفعال کردن نقش، مجوزهای آن را از همه کاربران این نقش می‌گیرد. مجوزهای سایر نقش‌ها باقی می‌مانند.'}
          {' '}عملیات وابسته به کد نقش مانند برخی امور مالی در این جدول قابل تغییر نیستند.
        </p>
        {error && <p role="alert" className="text-destructive">{error}</p>}
        {saved && <p role="status" className="text-emerald-700">نقش ذخیره شد.</p>}
        {!locked && <Button type="submit" disabled={busy || !dirty}>{busy ? 'در حال ذخیره…' : 'ذخیره نقش'}</Button>}
      </form>
    </div>
  </section>;
}
