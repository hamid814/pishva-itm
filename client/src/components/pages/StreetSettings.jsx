import { useEffect, useState } from 'react';
import api from '@/lib/api';

const empty = { name: '', readingOrder: '' };
const inputClass = 'mt-2 w-full rounded-lg border bg-background px-3 py-2';

export default function StreetSettings() {
  const [streets, setStreets] = useState(null);
  const [draft, setDraft] = useState(empty);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api('/streets', { signal: controller.signal, cache: 'no-store' })
      .then(data => setStreets(data.streets))
      .catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [attempt]);

  function edit(street) {
    setError('');
    setDraft(street);
  }

  async function save(event) {
    event.preventDefault();
    const { _id, name, readingOrder } = draft;
    setSaving(true);
    setError('');
    try {
      const { street } = await api(_id ? '/streets/' + _id : '/streets', {
        method: _id ? 'PUT' : 'POST', body: { name, readingOrder },
      });
      setStreets([...streets.filter(row => row._id !== street._id), street]
        .sort((a, b) => a.readingOrder - b.readingOrder || a.name.localeCompare(b.name, 'fa')));
      setDraft(empty);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-5 text-sm">
      <h2 className="text-lg font-bold">خیابان‌های شهرک</h2>
      <p className="text-muted-foreground">مأمور قرائت از خیابان با کوچک‌ترین شماره ترتیب شروع می‌کند.</p>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      {!streets ? (error
        ? <button onClick={() => { setError(''); setAttempt(attempt + 1); }}>تلاش دوباره</button>
        : <p>در حال دریافت خیابان‌ها…</p>) : <>
        <form onSubmit={save}>
          <fieldset disabled={saving} className="flex flex-wrap items-end gap-3">
            <label className="grow">نام خیابان
              <input required className={inputClass} value={draft.name}
                onChange={e => setDraft({ ...draft, name: e.target.value })} />
            </label>
            <label className="w-28">ترتیب بازدید
              <input required inputMode="numeric" className={inputClass} value={draft.readingOrder}
                onChange={e => setDraft({ ...draft, readingOrder: e.target.value })} />
            </label>
            <button className="rounded-lg bg-primary px-4 py-2 text-primary-foreground">
              {saving ? 'در حال ذخیره…' : draft._id ? 'ذخیره تغییرات' : 'افزودن خیابان'}
            </button>
            {draft._id && <button type="button" className="py-2" onClick={() => edit(empty)}>انصراف</button>}
          </fieldset>
        </form>
        {!streets.length && <p>هنوز خیابانی ثبت نشده است.</p>}
        <ul className="divide-y">
          {streets.map(street => (
            <li key={street._id} className="flex items-center gap-4 py-3">
              <span className="rounded-lg bg-muted px-3 py-1">{street.readingOrder.toLocaleString('fa-IR')}</span>
              <span className="flex-1 break-all">{street.name}</span>
              <button disabled={saving} className="text-primary" onClick={() => edit(street)}
                aria-label={'ویرایش ' + street.name}>ویرایش</button>
            </li>
          ))}
        </ul>
      </>}
    </section>
  );
}
