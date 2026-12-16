import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import service from '@/services/waterService';
import { fa, numbers, selectClass, useRequest } from './water';

export default function ReadingOrderDialog({ streets, initial, close, saved }) {
  const [street, setStreet] = useState(initial || streets[0]?._id || '');
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const discard = () => !busy && (!dirty || window.confirm('تغییرات ذخیره نشده‌اند. کنار گذاشته شوند؟'));
  return (
    <Dialog open onOpenChange={open => { if (!open && discard()) close(); }}>
      <DialogContent dir="rtl" className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>ترتیب بازدید انشعاب‌ها</DialogTitle>
          <DialogDescription>برای جابه‌جایی، دستگیره را بکشید یا از فلش‌ها استفاده کنید. شماره‌ها از ۱ ذخیره می‌شوند.</DialogDescription>
        </DialogHeader>
        {street ? <>
          <select className={selectClass} aria-label="خیابان مسیر بازدید" value={street} disabled={busy}
            onChange={e => { if (discard()) { setDirty(false); setStreet(e.target.value); } }}>
            {streets.map(s => <option value={s._id} key={s._id}>{s.name}</option>)}
          </select>
          <Order key={street} street={street} busy={busy} setBusy={setBusy} setDirty={setDirty} saved={saved} />
        </> : <p>هنوز خیابانی ثبت نشده است.</p>}
      </DialogContent>
    </Dialog>
  );
}

function Order({ street, busy, setBusy, setDirty, saved }) {
  const { data, error, reload } = useRequest(service.order, street);
  const [draft, setDraft] = useState(null);
  const [drag, setDrag] = useState(null);
  const [failure, setFailure] = useState(null);
  const list = useRef(null);
  const rows = draft ?? data?.subscriptions ?? [];
  const changed = rows.some((row, i) => row._id !== data.subscriptions[i]._id);

  function move(from, to) {
    if (busy || from === to || to < 0 || to >= rows.length) return;
    const next = rows.slice();
    next.splice(to, 0, ...next.splice(from, 1));
    setDraft(next);
    setDirty(next.some((row, i) => row._id !== data.subscriptions[i]._id));
    requestAnimationFrame(() => list.current?.children[to]?.scrollIntoView({ block: 'nearest' }));
  }

  function point(e) {
    if (!drag) return;
    const bounds = list.current.getBoundingClientRect();
    if (e.clientY < bounds.top + 32) list.current.scrollTop -= 20;
    if (e.clientY > bounds.bottom - 32) list.current.scrollTop += 20;
    const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-position]');
    if (target && list.current.contains(target)) setDrag({ ...drag, to: Number(target.dataset.position) });
  }

  async function save() {
    setBusy(true);
    setFailure(null);
    try {
      await service.saveOrder(street, rows.map(row => ({ id: row._id, readingOrder: row.readingOrder })));
      saved();
    } catch (err) {
      setFailure(err);
    } finally {
      setBusy(false);
    }
  }

  if (error) return <p role="alert">{error}<Button variant="link" onClick={reload}>تلاش مجدد</Button></p>;
  if (!data) return <p role="status">در حال دریافت مسیر…</p>;
  if (!rows.length) return <p>برای این خیابان انشعابی ثبت نشده است.</p>;
  return <>
    <ol ref={list} className="max-h-[48dvh] divide-y overflow-y-auto overscroll-contain rounded-xl border">
      {rows.map((row, i) => {
        const label = numbers(row);
        const plates = row.contracts.map(c => c.plateNumber).filter(Boolean).join('، ');
        return (
          <li key={row._id} data-position={i} className={'flex items-center gap-1 p-2 ' +
            (drag?.to === i ? 'bg-primary/15 ring-1 ring-inset ring-primary' : drag?.from === i ? 'opacity-50' : '')}>
            <span aria-hidden="true" className="cursor-grab touch-none select-none rounded p-2 text-muted-foreground hover:bg-muted active:cursor-grabbing"
              onPointerDown={e => {
                if (busy || e.button !== 0 || !e.isPrimary) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                setDrag({ from: i, to: i });
              }}
              onPointerMove={point} onLostPointerCapture={() => setDrag(null)}
              onPointerUp={() => { if (drag) move(drag.from, drag.to); setDrag(null); }}>
              <GripVertical size={18} />
            </span>
            <span className="min-w-6 text-center font-bold text-primary">{fa(i + 1)}</span>
            <div className="min-w-0 flex-1 break-words">
              <p className="font-medium">{row.owner || 'بدون نام'}</p>
              <p className="text-xs text-muted-foreground">قرارداد {label}{plates && ' · پلاک ' + plates}</p>
              {row.meterSerialNumber && <p className="text-xs text-muted-foreground">سریال {row.meterSerialNumber}</p>}
            </div>
            <Button size="icon-sm" variant="ghost" disabled={busy || !i} aria-label={'بالا بردن ' + label}
              onClick={() => move(i, i - 1)}><ArrowUp /></Button>
            <Button size="icon-sm" variant="ghost" disabled={busy || i === rows.length - 1} aria-label={'پایین بردن ' + label}
              onClick={() => move(i, i + 1)}><ArrowDown /></Button>
          </li>
        );
      })}
    </ol>
    {failure && <p role="alert" className="text-destructive">{failure.message}</p>}
    <footer className="flex flex-wrap items-center gap-2">
      <span className="me-auto text-muted-foreground">{fa(rows.length)} انشعاب</span>
      <Button variant="outline" disabled={busy || (!changed && !failure)}
        onClick={() => { setDraft(null); setDirty(false); setFailure(null); if (failure) reload(); }}>
        {failure ? 'دریافت مجدد' : 'بازنشانی'}
      </Button>
      <Button disabled={busy || !changed || failure?.status === 409} onClick={save}>
        {busy ? 'در حال ذخیره…' : 'ذخیره ترتیب'}
      </Button>
    </footer>
  </>;
}
