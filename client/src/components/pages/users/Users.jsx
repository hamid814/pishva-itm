import { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { UserPlus, Search, RefreshCw, Pencil, KeyRound } from 'lucide-react';
import api from '@/lib/api';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';

import { useStore } from '@/store/store';
import { useShallow } from 'zustand/react/shallow';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

import EditUserSheet from '@/components/pages/users/EditUserSheet';

const columns = [
  { key: 'contractCount', label: 'تعداد قرارداد', default: true },
  { key: 'name', label: 'نام و نام خانوادگی', default: true },
  { key: 'otherNames', label: 'نام های دیگر', default: false },
  { key: 'role', label: 'نقش', default: false },
  { key: 'naturalOrLegal', label: 'نوع شخصیت', default: false },
  { key: 'phoneNumber', label: 'شماره موبایل', default: false },
  { key: 'isActive', label: 'وضعیت فعالیت', default: true },
  { key: 'nationalId', label: 'کد ملی', default: false },
  { key: 'title', label: 'عنوان', default: true },
];

const defaultVisibleColumns = columns
  .filter((column) => column.default)
  .map((column) => column.key);

function ResetPassword({ user, close }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = form.get('password');
    if (password !== form.get('confirm')) return setError('تکرار رمز با رمز موقت یکسان نیست.');
    setBusy(true);
    setError('');
    try {
      await api('/users/' + user._id + '/reset-password', { method: 'POST', body: { password } });
      setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return <Dialog open onOpenChange={open => { if (!open && !busy) close(); }}>
    <DialogContent dir="rtl">
      <DialogTitle>بازنشانی رمز {user.name} ({user.phoneNumber})</DialogTitle>
      <DialogDescription>
        {done ? 'رمز موقت ثبت شد. کاربر باید پس از ورود رمز خودش را انتخاب کند.'
          : 'با ثبت رمز موقت، نشست‌های قبلی کاربر بسته می‌شوند و تغییر رمز در ورود بعدی الزامی است.'}
      </DialogDescription>
      {done ? <Button onClick={close}>بستن</Button> : <form onSubmit={submit} className="space-y-4">
        <label className="block">رمز موقت<Input type="password" dir="ltr" name="password" autoComplete="new-password" required /></label>
        <label className="block">تکرار رمز موقت<Input type="password" dir="ltr" name="confirm" autoComplete="new-password" required /></label>
        {error && <p role="alert" className="text-destructive">{error}</p>}
        <Button disabled={busy} type="submit">ثبت رمز موقت</Button>
      </form>}
    </DialogContent>
  </Dialog>;
}

export default function Users() {
  const account = useStore(state => state.user);
  const roleLabels = Object.fromEntries(account.roleOptions.map(r => [r.code, r.name]));
  const canCreate = account.permissions.some(p => ['users.create', 'contractors.create'].includes(p));
  const { users, pagination, usersLoading, usersError, fetchUsers } = useStore(
    useShallow((state) => ({
      users: state.users,
      pagination: state.pagination,
      usersLoading: state.usersLoading,
      usersError: state.usersError,
      fetchUsers: state.fetchUsers,
    })),
  );

  // Local filters
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [isActive, setIsActive] = useState('');
  const [page, setPage] = useState(1);
  const [selectedUser, setSelectedUser] = useState(null);
  const [resetTarget, setResetTarget] = useState(null);

  // Visible columns
  const [visibleColumns, setVisibleColumns] = useState(() => {
    try {
      const saved = localStorage.getItem('users-visible-columns');

      if (!saved) return defaultVisibleColumns;

      const parsed = JSON.parse(saved);

      if (!Array.isArray(parsed)) return defaultVisibleColumns;

      const validColumns = parsed.map(key => key === 'contractNumber' ? 'contractCount' : key).filter((key) =>
        columns.some((column) => column.key === key),
      );

      return validColumns.length ? validColumns : defaultVisibleColumns;
    } catch {
      return defaultVisibleColumns;
    }
  });

  const toggleColumn = (key) => {
    setVisibleColumns((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    );
  };

  // Fetch users
  useEffect(() => {
    fetchUsers({
      page,
      limit: 10,
      search: search.trim(),
      role,
      isActive,
    }).catch(() => {});
  }, [page, search, role, isActive, fetchUsers]);

  // Save visible columns
  useEffect(() => {
    localStorage.setItem(
      'users-visible-columns',
      JSON.stringify(visibleColumns),
    );
  }, [visibleColumns]);

  const handleFilterChange = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  const handleRefresh = () => {
    fetchUsers({
      page,
      limit: 10,
      search: search.trim(),
      role,
      isActive,
    }).catch(() => {});
  };

  const visibleColumnDefinitions = columns.filter((column) =>
    visibleColumns.includes(column.key),
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold mb-2">مدیریت کاربران</h1>
          <p className="text-muted-foreground">مدیریت کاربران نرم‌افزار</p>
        </div>

        {canCreate && <Link
          href="/users/new"
          className="inline-flex h-9 items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-xs transition-colors hover:bg-primary/90"
        >
          <UserPlus className="ml-2 h-4 w-4" />
          کاربر جدید
        </Link>}
      </div>

      <div className="flex flex-col gap-3 md:flex-row">
        <div className="relative flex-1">
          <Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => handleFilterChange(setSearch)(e.target.value)}
            placeholder="نام، موبایل، کد ملی یا شماره قرارداد"
            className="pr-10"
          />
        </div>

        <select
          value={role}
          onChange={(e) => handleFilterChange(setRole)(e.target.value)}
          className="h-10 rounded-md border bg-background px-3 text-sm"
        >
          <option value="">همه نقش‌ها</option>
          {Object.entries(roleLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>

        <select
          value={isActive}
          onChange={(e) => handleFilterChange(setIsActive)(e.target.value)}
          className="h-10 rounded-md border bg-background px-3 text-sm"
        >
          <option value="">همه وضعیت‌ها</option>
          <option value="true">فعال</option>
          <option value="false">غیرفعال</option>
        </select>

        <details className="relative">
          <summary className="h-10 cursor-pointer list-none rounded-md border px-4 flex items-center gap-2 text-sm">
            انتخاب ستون‌ها
            <span className="text-muted-foreground">
              ({visibleColumns.length})
            </span>
          </summary>

          <div className="absolute left-0 top-full z-50 mt-2 w-56 rounded-md border bg-background p-3 shadow-lg">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-medium">ستون‌های قابل نمایش</span>

              <button
                type="button"
                className="text-xs text-primary"
                onClick={() => setVisibleColumns(defaultVisibleColumns)}
              >
                بازنشانی
              </button>
            </div>

            <div className="space-y-3">
              {columns.map((column) => (
                <label
                  key={column.key}
                  className="flex cursor-pointer items-center gap-2 text-sm"
                >
                  <input
                    type="checkbox"
                    checked={visibleColumns.includes(column.key)}
                    onChange={() => toggleColumn(column.key)}
                    disabled={
                      visibleColumns.length === 1 &&
                      visibleColumns.includes(column.key)
                    }
                  />
                  {column.label}
                </label>
              ))}
            </div>
          </div>
        </details>

        <Button
          variant="outline"
          onClick={handleRefresh}
          disabled={usersLoading}
        >
          <RefreshCw
            className={`ml-2 h-4 w-4 ${usersLoading ? 'animate-spin' : ''}`}
          />
          بروزرسانی
        </Button>
      </div>

      {usersError && (
        <div className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          {usersError}
        </div>
      )}

      <div className="rounded-lg border">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-right">
            <thead className="bg-muted/50">
              <tr>
                {visibleColumnDefinitions.map((column) => (
                  <th key={column.key} className="p-3 whitespace-nowrap">
                    {column.label}
                  </th>
                ))}
                <th className="p-3 whitespace-nowrap">عملیات</th>
              </tr>
            </thead>

            <tbody>
              {usersLoading ? (
                <tr>
                  <td
                    colSpan={visibleColumns.length}
                    className="p-8 text-center text-muted-foreground"
                  >
                    در حال دریافت اطلاعات...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td
                    colSpan={visibleColumns.length}
                    className="p-8 text-center text-muted-foreground"
                  >
                    کاربری پیدا نشد.
                  </td>
                </tr>
              ) : (
                users.map((user) => (
                  <tr key={user._id} className="border-t hover:bg-muted/30">
                    {visibleColumnDefinitions.map((column) => {
                      let value = user[column.key];
                      if (column.key === 'name' && (user.role === 'contractor' || user.contractNumber || user.contracts?.length)) {
                        value = <Link href={`/users/${user._id}/file`} className="text-primary underline underline-offset-4">
                          {user.name} · پرونده
                        </Link>;
                      }

                      if (column.key === 'contractCount') {
                        const count = (user.contracts?.length ?? 0) + (user.contractNumber ? 1 : 0);
                        value = count ? (
                          <Link href={`/contracts?owner=${user._id}`}
                            className="text-primary underline underline-offset-4">
                            {count.toLocaleString('fa-IR')} قرارداد
                          </Link>
                        ) : '—';
                      }

                      if (column.key === 'role') {
                        value = user.roles.map(code => roleLabels[code] || code).join('، ');
                      }

                      if (column.key === 'isActive') {
                        value = user.isActive ? 'فعال' : 'غیرفعال';
                      }

                      if (column.key === 'naturalOrLegal') {
                        value =
                          user.naturalOrLegal === 'legal' ? 'حقوقی' : 'حقیقی';
                      }

                      return (
                        <td key={column.key} className="p-3 whitespace-nowrap">
                          {value ?? '-'}
                        </td>
                      );
                    })}
                    <td className="p-3">
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={!user.canEdit}
                        onClick={() => setSelectedUser(user)}
                        title="ویرایش کاربر"
                      >
                        <Pencil size={16} />
                      </Button>
                      {user.canResetPassword && <Button variant="ghost" size="icon"
                        onClick={() => setResetTarget(user)} title="بازنشانی رمز عبور" aria-label="بازنشانی رمز عبور">
                        <KeyRound size={16} />
                      </Button>}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">
          تعداد کل کاربران: {pagination?.total ?? 0}
        </span>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1 || usersLoading}
            onClick={() => setPage((prev) => prev - 1)}
          >
            قبلی
          </Button>

          <span>
            صفحه {page} از {pagination?.totalPages ?? 0}
          </span>

          <Button
            variant="outline"
            size="sm"
            disabled={page >= (pagination?.totalPages ?? 0) || usersLoading}
            onClick={() => setPage((prev) => prev + 1)}
          >
            بعدی
          </Button>
        </div>
      </div>
      {resetTarget && <ResetPassword user={resetTarget} close={() => setResetTarget(null)} />}
      {selectedUser && <EditUserSheet
        key={selectedUser._id}
        user={selectedUser}
        open
        onSaved={handleRefresh}
        onOpenChange={(open) => {
          if (!open) setSelectedUser(current => current === selectedUser ? null : current);
        }}
      />}
    </div>
  );
}
