import { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { UserPlus, Search, RefreshCw } from 'lucide-react';

import api from '@/lib/api';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const roleLabels = {
  contractor: 'پیمانکار',
  superuser: 'سوپریوزر',
  boardmember: 'عضو هیئت مدیره',
  admin: 'مدیر سیستم',
  security: 'حراست',
  employee: 'کارمند',
  accountant: 'حسابدار',
};

const columns = [
  { key: 'name', label: 'نام و نام خانوادگی', default: true },
  { key: 'otherNames', label: 'نام های دیگر', default: false },
  { key: 'phoneNumber', label: 'شماره موبایل', default: true },
  { key: 'title', label: 'عنوان', default: true },
  { key: 'role', label: 'نقش', default: true },
  { key: 'isActive', label: 'وضعیت فعالیت', default: true },
  { key: 'nationalId', label: 'کد ملی', default: false },
  { key: 'naturalOrLegal', label: 'نوع شخصیت', default: false },
  { key: 'contractNumber', label: 'شماره قرارداد', default: false },
  { key: 'area', label: 'مساحت', default: false },
  { key: 'businessType', label: 'نوع فعالیت', default: false },
  { key: 'address', label: 'آدرس', default: false },
  { key: 'plateNumber', label: 'پلاک', default: false },
];

const defaultVisibleColumns = columns
  .filter((column) => column.default)
  .map((column) => column.key);

export default function Users() {
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [isActive, setIsActive] = useState('');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [pagination, setPagination] = useState({
    total: 0,
    totalPages: 0,
    limit: 10,
  });

  const [visibleColumns, setVisibleColumns] = useState(defaultVisibleColumns);

  const toggleColumn = (key) => {
    setVisibleColumns((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    );
  };

  const fetchUsers = async () => {
    try {
      setLoading(true);
      setError('');

      const params = new URLSearchParams({
        page: String(page),
        limit: '10',
      });

      if (search.trim()) params.set('search', search.trim());
      if (role) params.set('role', role);
      if (isActive) params.set('isActive', isActive);

      const data = await api(`/users?${params.toString()}`);

      setUsers(data.users);
      setPagination(data.pagination);
    } catch (err) {
      setError(err.message || 'خطا در دریافت کاربران');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, [page, search, role, isActive]);

  const handleFilterChange = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold mb-2">مدیریت کاربران</h1>
          <p className="text-muted-foreground">مدیریت کاربران نرم‌افزار</p>
        </div>

        <Button asChild>
          <Link href="/users/new">
            <UserPlus className="ml-2 h-4 w-6" />
            کاربر جدید
          </Link>
        </Button>
      </div>

      <div className="flex flex-col gap-3 md:flex-row">
        <div className="relative flex-1">
          <Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => handleFilterChange(setSearch)(e.target.value)}
            placeholder="جست‌وجو بر اساس نام، موبایل یا کد ملی..."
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

        <Button variant="outline" onClick={fetchUsers} disabled={loading}>
          <RefreshCw
            className={`ml-2 h-4 w-4 ${loading ? 'animate-spin' : ''}`}
          />
          بروزرسانی
        </Button>
      </div>

      {error && (
        <div className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <div className="rounded-lg border">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-right">
            <thead className="bg-muted/50">
              <tr>
                {columns
                  .filter((column) => visibleColumns.includes(column.key))
                  .map((column) => (
                    <th key={column.key} className="p-3 whitespace-nowrap">
                      {column.label}
                    </th>
                  ))}
              </tr>
            </thead>

            <tbody>
              {loading ? (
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
                    {columns
                      .filter((column) => visibleColumns.includes(column.key))
                      .map((column) => {
                        let value = user[column.key];

                        if (column.key === 'role') {
                          value = roleLabels[user.role] || user.role;
                        }

                        if (column.key === 'isActive') {
                          value = user.isActive ? 'فعال' : 'غیرفعال';
                        }

                        if (column.key === 'naturalOrLegal') {
                          value =
                            user.naturalOrLegal === 'legal' ? 'حقوقی' : 'حقیقی';
                        }

                        return (
                          <td
                            key={column.key}
                            className="p-3 whitespace-nowrap"
                          >
                            {value ?? '-'}
                          </td>
                        );
                      })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">
          تعداد کل کاربران: {pagination.total}
        </span>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1 || loading}
            onClick={() => setPage((prev) => prev - 1)}
          >
            قبلی
          </Button>

          <span>
            صفحه {page} از {pagination.totalPages}
          </span>

          <Button
            variant="outline"
            size="sm"
            disabled={page >= pagination.totalPages || loading}
            onClick={() => setPage((prev) => prev + 1)}
          >
            بعدی
          </Button>
        </div>
      </div>
    </div>
  );
}
