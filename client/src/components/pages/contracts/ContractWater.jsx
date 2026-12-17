import { useMemo, useState } from 'react';
import { useStore } from '@/store/store';
import { Button } from '@/components/ui/button';
import service from '@/services/waterService';
import MeterFields from '../water/MeterFields';
import { fa, numbers, selectClass, useRequest } from '../water/water';

const loadStreets = (_, signal) => service.streets(signal);

function NewBranch({ value, change }) {
  const { data, error, reload } = useRequest(loadStreets);
  return <>
    {error && <p role="alert">{error} <Button type="button" variant="link" onClick={reload}>تلاش مجدد</Button></p>}
    {data && !data.streets.length && <p>ابتدا در تنظیمات خیابان ثبت کنید.</p>}
    <MeterFields streets={data?.streets ?? []} value={value.fields} change={fields => change({ mode: 'new', fields })} />
  </>;
}

function ExistingBranch({ owner, value, change }) {
  const [page, setPage] = useState(1);
  const params = useMemo(() => ({ owner, page }), [owner, page]);
  const { data, error, reload } = useRequest(service.list, params);
  function move(next) {
    change({ mode: 'existing' });
    setPage(next);
  }
  return <>
    <label>انشعاب طرف قرارداد *
      <select className={selectClass} required value={value.id || ''}
        onChange={e => change({ mode: 'existing', id: e.target.value })}>
        <option value="">{data ? data.subscriptions.length ? 'انتخاب انشعاب' : 'این طرف قرارداد انشعابی ندارد' : 'انتخاب انشعاب'}</option>
        {data?.subscriptions.map(row => <option key={row._id} value={row._id}>
          {row.street?.name} · ترتیب {fa(row.readingOrder)} · قرارداد {numbers(row)}
        </option>)}
      </select>
    </label>
    {error && <p role="alert">{error} <Button type="button" variant="link" onClick={reload}>تلاش مجدد</Button></p>}
    {data?.pagination.totalPages > 1 && <div className="flex items-center gap-2">
      <Button type="button" variant="outline" disabled={page === 1} onClick={() => move(page - 1)}>قبلی</Button>
      {fa(page)} از {fa(data.pagination.totalPages)}
      <Button type="button" variant="outline" disabled={page >= data.pagination.totalPages} onClick={() => move(page + 1)}>بعدی</Button>
    </div>}
  </>;
}

export default function ContractWater({ owner, value, change }) {
  const permissions = useStore(state => state.user?.permissions);
  const create = permissions?.includes('water.subscriptions.create');
  const attach = owner && permissions?.includes('water.subscriptions.update') &&
    permissions.includes('water.subscriptions.read');
  if (!create && !attach) return null;
  return (
    <div className="space-y-3 rounded-xl border p-3 text-sm sm:col-span-2">
      <label className="block space-y-1">انشعاب آب
        <select className={selectClass} value={value?.mode || ''}
          onChange={e => change(e.target.value ? { mode: e.target.value, fields: {} } : undefined)}>
          <option value="">بدون انشعاب</option>
          {create && <option value="new">ایجاد انشعاب جدید</option>}
          {attach && <option value="existing">اتصال به انشعاب موجود طرف قرارداد</option>}
        </select>
      </label>
      {value?.mode === 'new' && <NewBranch value={value} change={change} />}
      {value?.mode === 'existing' && <ExistingBranch owner={owner} value={value} change={change} />}
    </div>
  );
}
