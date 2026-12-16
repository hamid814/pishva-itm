import { useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import service from '@/services/waterService';
import { prepareMeterPhoto } from './meterImage';

function Preview({ src }) {
  const [zoom, setZoom] = useState(false);
  const [failed, setFailed] = useState(false);
  if (failed) return <p role="alert">تصویر قابل نمایش نیست.</p>;
  return <div className="space-y-2">
    <Button type="button" size="sm" variant="outline" aria-pressed={zoom}
      onClick={() => setZoom(!zoom)}>{zoom ? 'نمایش کامل' : 'بزرگ‌نمایی'}</Button>
    <div dir="ltr" className="max-h-[45dvh] overflow-auto rounded-lg bg-muted">
      <img src={src} alt="تصویر کنتور آب" onError={() => setFailed(true)}
        className={zoom ? 'w-[200%] max-w-none' : 'mx-auto max-h-[42dvh] object-contain'} />
    </div>
  </div>;
}

export function StoredPhoto({ id, reading }) {
  const [open, setOpen] = useState(false);
  if (!reading.hasPhoto || !id) return null;
  return <div className="space-y-2">
    <Button type="button" variant="outline" size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>
      <Camera />{open ? 'بستن تصویر' : 'مشاهده تصویر کنتور'}
    </Button>
    {open && <Preview src={service.photoUrl(id, reading._id)} />}
  </div>;
}

export function MeterPhoto({ photo, change }) {
  const camera = useRef(null);
  const gallery = useRef(null);
  const serial = useRef(0);
  const url = photo?.url;
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  useEffect(() => () => { serial.current++; }, []);
  async function choose(event) {
    const file = event.target.files[0];
    if (!file) return;
    event.target.value = '';
    const sequence = ++serial.current;
    change({ loading: true });
    try {
      const prepared = await prepareMeterPhoto(file);
      if (sequence === serial.current) change({ ...prepared, url: URL.createObjectURL(prepared.file) });
    } catch (err) {
      if (sequence === serial.current) change({ error: err.name === 'Error' ? err.message : 'تصویر قابل خواندن نیست. عکس دیگری بگیرید.' });
    }
  }
  return <section className="min-w-0 space-y-3 rounded-xl border p-3">
    <p className="font-medium">تصویر کنتور (اختیاری)</p>
    <div className="flex flex-wrap gap-2">
      <input ref={camera} hidden type="file" accept="image/*" capture="environment" onChange={choose} />
      <input ref={gallery} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={choose} />
      <Button type="button" variant="outline" onClick={() => camera.current.click()}><Camera />گرفتن عکس</Button>
      <Button type="button" variant="outline" onClick={() => gallery.current.click()}><ImagePlus />انتخاب فایل</Button>
      {photo && <Button type="button" variant="ghost" onClick={() => { serial.current++; change(null); }}>حذف عکس</Button>}
    </div>
    {photo?.loading && <p role="status">در حال فشرده‌سازی و بررسی وضوح…</p>}
    {photo?.error && <p role="alert" className="text-destructive">{photo.error}</p>}
    {url && <>
      <p className="text-xs text-muted-foreground">نسخه نهایی · {Math.ceil(photo.file.size / 1024).toLocaleString('fa-IR')} کیلوبایت</p>
      {photo.warnings.length > 0 && <p role="alert" className="rounded-lg bg-amber-500/10 p-2">
        {photo.warnings.join('، ')}. اگر اعداد خوانا نیستند، عکس را عوض کنید.
      </p>}
      <Preview key={url} src={url} />
      <label className="flex items-center gap-2">
        <input type="checkbox" required checked={photo.confirmed} onChange={e => change({ ...photo, confirmed: e.target.checked })} />
        وضوح تصویر و خوانایی اعداد کنتور را تأیید می‌کنم.
      </label>
    </>}
  </section>;
}
