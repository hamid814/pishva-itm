import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import api, { API_BASE_URL } from '@/lib/api';
import { WaterDate } from './water/WaterDate';
import { selectClass, today, useRequest } from './water/water';
import { prepareMeterPhoto } from './water/meterImage';
import MyBills from './MyBills';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';

const load = (path, signal) => api(path, { signal, cache: 'no-store' });
const states = { review: 'در انتظار حسابدار', pending: 'در انتظار مدیر', approved: 'تأیید شده',
  rejected: 'رد شده', cancelled: 'باطل شده' };
const methods = { transfer: 'انتقال بانکی / کارت‌به‌کارت', pos: 'کارت‌خوان', gateway: 'درگاه اینترنتی' };
const fmt = n => n.toLocaleString('fa-IR');

export default function Receipts({ inbox = false }) {
  const { data, error, reload } = useRequest(load, inbox ? '/receipts/inbox' : '/receipts/mine');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [paying, setPaying] = useState(null);
  async function send(path, body) {
    setBusy(true);
    setNotice('');
    try {
      const result = await api(path, { method: 'POST', body });
      setPaying(null);
      setNotice('وضعیت رسید · ' + states[result.status]);
      reload();
    } catch (err) {
      if (err.data?.excess && window.confirm(err.message + ' رسید ثبت شود؟')) {
        const input = JSON.parse(body.get('reading'));
        body.set('reading', JSON.stringify({ ...input, confirmExcess: true }));
        return await send(path, body);
      }
      setNotice(err.message);
    } finally { setBusy(false); }
  }
  function selectBill(bill) {
    setNotice('');
    setPaying(bill);
  }
  return <section dir="rtl" className={'min-w-0 space-y-4 text-sm ' + (inbox ? 'max-w-3xl' : '')}>
    <h1 className="text-xl font-bold">{inbox ? 'بررسی رسیدهای طرف‌های قرارداد' : 'قبوض و رسیدهای من'}</h1>
    {notice && !paying && <p role="status" className="rounded-xl border bg-muted/50 p-3">{notice}</p>}
    {error ? <p role="alert">{error}<Button onClick={reload}>تلاش مجدد</Button></p> : !data ? <p>در حال دریافت…</p> :
      !inbox ? <>
        <MyBills data={data} pay={selectBill} />
        {paying && <Dialog open onOpenChange={open => { if (!open && !busy) selectBill(null); }}>
          <DialogContent dir="rtl" className="max-h-[90dvh] grid-cols-1 overflow-y-auto sm:max-w-2xl">
            <DialogHeader className="pl-7">
              <DialogTitle>پرداخت قبض <bdi>{paying.number}</bdi></DialogTitle>
              <DialogDescription>پس از واریز به حساب شرکت، مشخصات پرداخت و تصویر فیش را ارسال کنید.</DialogDescription>
            </DialogHeader>
            <div className="flex flex-wrap justify-between gap-2 rounded-xl bg-muted p-3">
              <span>سررسید <bdi>{paying.dueOn}</bdi></span>
              <strong>مانده قبض {fmt(paying.total - paying.paid)} ریال</strong>
            </div>
            <fieldset disabled={busy} className="min-w-0">
              <Entry bill={paying} accounts={data.accounts} send={send} />
            </fieldset>
            {notice && <p role="alert" className="text-destructive">{notice}</p>}
          </DialogContent>
        </Dialog>}
      </> : <fieldset disabled={busy} className="min-w-0 space-y-4">
        <h2 className="font-bold">در انتظار بررسی</h2>
        {!data.receipts.length && <p>رسیدی برای نمایش وجود ندارد.</p>}
        {data.receipts.map(r => <article key={r._id} className="space-y-2 break-words rounded-xl border bg-card p-4">
          <strong>{r.contractor?.name} · قبض <bdi>{r.bill?.number}</bdi> · {fmt(r.amount)} ریال · {states[r.status]}</strong>
          <p>{methods[r.method]} · <bdi>{r.receivedOn}</bdi> · پیگیری <bdi>{r.tracking}</bdi></p>
          <p>{r.destination.title} · {r.destination.bank} · <bdi>{r.destination.accountNumber}</bdi></p>
          <a target="_blank" rel="noreferrer" className="underline" href={API_BASE_URL + '/receipts/' + r._id + '/photo'}>مشاهده تصویر فیش</a>
          {r.review?.reason && <p>دلیل رد · {r.review.reason}</p>}
          {inbox && <form className="space-y-2" onSubmit={e => {
            e.preventDefault();
            send('/receipts/' + r._id + '/review', { action: 'reject', reason: new FormData(e.currentTarget).get('reason') });
          }}>
            <p>مانده قبض {fmt(r.bill.total - r.bill.paid)} ریال</p>
            <Button type="button" onClick={() => send('/receipts/' + r._id + '/review', { action: 'accept' })}>
              {r.requiresManager ? 'تأیید و ارسال به مدیر' : 'تأیید رسید'}
            </Button>
            <label className="block">دلیل رد<Input name="reason" maxLength={1000} required /></label>
            <Button variant="destructive" type="submit">رد رسید</Button>
          </form>}
        </article>)}
      </fieldset>}
  </section>;
}

function Entry({ bill, accounts, send }) {
  const [receivedOn, setDate] = useState(today);
  const [requestId] = useState(() => Array.from(crypto.getRandomValues(new Uint8Array(18)),
    n => n.toString(16).padStart(2, '0')).join(''));
  const [photo, setPhoto] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);
  async function choose(e) {
    const file = e.target.files[0];
    setError('');
    setPhoto(null);
    if (!file) return;
    setLoading(true);
    try {
      const image = await prepareMeterPhoto(file);
      setPhoto({ url: URL.createObjectURL(image.file), file: image.file });
    }
    catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }
  async function submit(e) {
    e.preventDefault();
    const input = Object.fromEntries(new FormData(e.currentTarget));
    const body = new FormData();
    body.set('reading', JSON.stringify({ ...input, receivedOn, requestId }));
    body.set('confirmed', 'true');
    body.set('photo', photo.file, 'receipt.jpg');
    send('/receipts/bills/' + bill._id, body);
  }
  return <form onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2 [&_label]:min-w-0 [&_label]:space-y-1.5">
    <label className="sm:col-span-2">حساب مقصد<select className={selectClass} name="account" required defaultValue="">
      <option value="">{accounts.length ? 'انتخاب حساب' : 'حساب فعالی تعریف نشده است'}</option>
      {accounts.map(a => <option value={a._id} key={a._id}>{a.title} · {a.bank} · {a.accountNumber} {a.iban}</option>)}
    </select></label>
    <label>روش پرداخت<select className={selectClass} name="method">
      {Object.entries(methods).map(([k, title]) => <option key={k} value={k}>{title}</option>)}
    </select></label>
    <WaterDate title="تاریخ پرداخت" value={receivedOn} change={setDate} required />
    <label>مبلغ (ریال)<Input name="amount" inputMode="numeric" required /></label>
    <label>شماره پیگیری<Input name="tracking" required /></label>
    <label className="sm:col-span-2">تصویر فیش<Input type="file" accept="image/jpeg,image/png,image/webp" disabled={loading} onChange={choose} required /></label>
    {error && <p role="alert">{error}</p>}
    {photo && <div className="sm:col-span-2"><img className="max-h-80" src={photo.url} alt="پیش‌نمایش فیش" />
      <label><input type="checkbox" required /> اطلاعات تصویر خواناست و تأیید می‌کنم</label></div>}
    <Button className="sm:col-span-2" disabled={!photo || loading || !accounts.length} type="submit">ارسال برای حسابدار</Button>
  </form>;
}
