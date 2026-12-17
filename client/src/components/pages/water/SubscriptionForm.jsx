import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import contracts from '@/services/contractService';
import { fa, useRequest } from './water';
import MeterFields from './MeterFields';

function ContractPicker({ initial, chosen, change }) {
  const [query, setQuery] = useState({ page: 1 });
  const [term, setTerm] = useState('');
  const owner = initial?.owner?._id || chosen[0]?.owner.id;
  const params = useMemo(() => ({ ...query, withoutWater: true, owner: owner || '' }), [query, owner]);
  const { data, error, reload } = useRequest(contracts.list, params);
  const search = () => setQuery({ search: term.trim(), page: 1 });
  return (
    <div className="space-y-2 rounded-xl border p-3">
      <p className="font-medium">قراردادهای انشعاب *</p>
      <p className="text-xs text-muted-foreground">{initial?.owner?.name || chosen[0]?.owner.name || 'یک یا چند قرارداد بدون انشعاب از یک طرف قرارداد انتخاب کنید.'}</p>
      <div className="flex flex-wrap gap-2">
        {initial?.contracts.map(c => <span key={c._id} className="rounded-lg bg-muted p-2">{fa(c.contractNumber)}</span>)}
        {chosen.map(c => <Button key={c._id} type="button" variant="secondary" onClick={() => {
          change(chosen.filter(item => item._id !== c._id)); setQuery({ page: 1 }); setTerm('');
        }}>{fa(c.contractNumber)} ×</Button>)}
      </div>
      <div className="flex gap-2">
        <Input aria-label="جست‌وجوی قرارداد" placeholder="شماره قرارداد یا نام طرف قرارداد" value={term}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); search(); } }}
          onChange={e => setTerm(e.target.value)} />
        <Button type="button" variant="outline" onClick={search}>جست‌وجو</Button>
      </div>
      {error ? <p role="alert">{error}<Button type="button" variant="link" onClick={reload}>تلاش مجدد</Button></p>
        : !data ? <p>در حال دریافت…</p> : <>
          <div className="max-h-32 divide-y overflow-auto">
            {!data.contracts.length && <p>قرارداد آزاد پیدا نشد.</p>}
            {data.contracts.map(c => <button key={c._id} type="button"
              disabled={chosen.some(item => item._id === c._id)}
              className="flex w-full justify-between gap-2 p-2 text-right hover:bg-muted disabled:opacity-40"
              onClick={() => { change([...chosen, c]); setQuery({ page: 1 }); setTerm(''); }}>
              <span>{c.owner.name} · قرارداد {fa(c.contractNumber)}</span><span>{c.plateNumber}</span>
            </button>)}
          </div>
          {data.pagination.totalPages > 1 && <div className="flex items-center justify-between">
            <Button type="button" size="sm" variant="ghost" disabled={query.page === 1}
              onClick={() => setQuery({ ...query, page: query.page - 1 })}>قبلی</Button>
            {fa(query.page)} از {fa(data.pagination.totalPages)}
            <Button type="button" size="sm" variant="ghost" disabled={query.page >= data.pagination.totalPages}
              onClick={() => setQuery({ ...query, page: query.page + 1 })}>بعدی</Button>
          </div>}
        </>}
    </div>
  );
}

export default function SubscriptionForm({ row, streets, submit }) {
  const [chosen, setChosen] = useState([]);
  const [fields, setFields] = useState(() => ({
    street: row?.street?._id, readingOrder: row?.readingOrder, branchSize: row?.branchSize,
    meterType: row?.meterType, meterSerialNumber: row?.meterSerialNumber,
    meterInstallationDate: row?.meterInstallationDate, hasShutoffValve: row?.hasShutoffValve,
  }));
  if (!streets?.length) return <p>ابتدا در تنظیمات، خیابان‌های شهرک را ثبت کنید.</p>;
  return (
    <form className="space-y-4" onSubmit={event => {
      event.preventDefault();
      submit({ ...fields, contracts: [...(row?.contracts || []), ...chosen].map(c => c._id) });
    }}>
      <ContractPicker initial={row} chosen={chosen} change={setChosen} />
      <MeterFields streets={streets} value={fields} change={setFields} />
      <Button type="submit" disabled={(!row && !chosen.length) || (fields.meterType === 'smart' && !fields.meterInstallationDate)}>
        {row ? 'ذخیره تغییرات' : 'ثبت انشعاب'}
      </Button>
    </form>
  );
}
