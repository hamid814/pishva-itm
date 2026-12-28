import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import api from '@/lib/api';
import OwnerPicker from './OwnerPicker';
import { WaterDate as DateField } from '../water/WaterDate';
import { Loading } from '../charge/Shared';
import { useAction, useData } from '../charge/hooks';
import { lastDay } from '../charge/charge';

export default function Ownership({ row, close, saved }) {
  const path = '/contracts/' + row.contractNumber;
  const query = useData(path + '/ownership');
  const [choosing, choose] = useState(false);
  const [owner, select] = useState(null);
  const [date, setDate] = useState('');
  const { busy, run, error } = useAction();
  function transfer() {
    if (!window.confirm('انتقال قرارداد ' + row.contractNumber + ' از ' + row.owner.name + ' به ' + owner.name +
      ' از ابتدای ' + date + ' تأیید می‌شود؟ بدهی‌های قبلی منتقل نخواهند شد.')) return;
    run(async () => {
      const result = await api(path + '/transfer', { method: 'POST',
        body: { newOwnerId: owner._id, transferDate: date, updatedAt: row.updatedAt } });
      saved('مالکیت قرارداد منتقل شد.' + (result.waterReviewRequired ? ' صدور آب تا بررسی انشعاب متوقف است.' : ''));
    });
  }
  return <Dialog open onOpenChange={open => { if (!open && !busy) close(); }}>
    <DialogContent dir="rtl" className="max-h-[90dvh] overflow-y-auto text-sm">
      <DialogHeader><DialogTitle>مالکیت قرارداد {row.contractNumber}</DialogTitle>
        <DialogDescription>مالک جاری {row.owner.name} · خاتمه <bdi>{row.contractEndDate || 'تعیین نشده'}</bdi></DialogDescription>
      </DialogHeader>
      {!query.data ? <Loading request={query} /> : <>
        {!query.data.ownershipHistory.length && <p>تاریخچهٔ معتبر ثبت نشده است. ابتدا شروع قرارداد را بررسی کنید.</p>}
        {query.data.ownershipHistory.map(h => <div key={h._id} className="rounded-lg border p-3">
          <strong>{h.owner?.name || 'مالک نامشخص'}</strong>
          <p><bdi>{h.startDate}</bdi> تا <bdi>{h.endDate ? lastDay(h.endDate) : row.contractEndDate || 'ادامه دارد'}</bdi></p>
          <span className="text-xs text-muted-foreground">ثبت {new Date(h.registeredAt).toLocaleDateString('fa-IR')} · {h.registeredBy?.name || '—'}</span>
        </div>)}
        {row.waterReviewRequired && <p>انشعاب آب نیازمند بررسی است.</p>}
        {row.canTransfer && !!query.data.ownershipHistory.length && (!choosing ?
          <Button onClick={() => choose(true)}>انتقال مالکیت</Button> :
          <fieldset disabled={busy} className="min-w-0 space-y-3">
            <p>روز انتقال به مالک جدید تعلق دارد. صدور آب متصل تا بررسی متوقف می‌شود. بدهی و پرداخت قبلی نزد مالک قبلی می‌ماند.</p>
            {!owner ? <OwnerPicker renderOwner={u => <button key={u._id} type="button" disabled={u._id === row.owner.id}
              className="flex w-full justify-between rounded-lg border p-3 hover:bg-muted disabled:opacity-50" onClick={() => select(u)}>
              {u.name}<bdi>{u.phoneNumber}</bdi></button>} /> :
              <><p>مالک جدید {owner.name} <Button variant="link" onClick={() => select(null)}>تغییر</Button></p>
                <DateField title="تاریخ انتقال" value={date} change={setDate} />
                <Button disabled={!date} onClick={transfer}>تأیید انتقال</Button></>}
          </fieldset>)}
      </>}
      {error && <p role="alert" className="text-destructive">{error}</p>}
    </DialogContent>
  </Dialog>;
}
