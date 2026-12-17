import { Suspense, useState } from 'react';
import { Link } from 'wouter';
import { useStore } from '@/store/store';
import { availableBillForms, billForms, serviceLabels } from './services';

export default function NewBill() {
  const permissions = useStore(state => state.user?.permissions);
  const forms = availableBillForms(permissions);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const selected = forms.find(service => service.code === code) ?? forms[0];
  if (!selected) return <p role="alert">مجوز صدور قبض را ندارید.</p>;
  const { Form } = selected;

  return <div dir="rtl" className="mx-auto max-w-3xl space-y-4 text-sm">
    <header className="flex items-center justify-between gap-3">
      <h1 className="text-xl font-bold">صدور قبض جدید</h1>
      <Link href="/bills" className="text-primary underline">مدیریت قبوض</Link>
    </header>
    <label className="block space-y-2 rounded-xl border bg-card p-4">
      <span className="font-bold">نوع خدمت</span>
      <select className="block h-10 w-full rounded-md border bg-background px-3"
        value={selected.code} disabled={busy} onChange={event => setCode(event.target.value)}>
        {forms.map(({ code }) => <option key={code} value={code}>{serviceLabels[code]}</option>)}
        {billForms.filter(item => !item.Form).map(({ code }) =>
          <option key={code} value={code} disabled>{serviceLabels[code]} (غیرفعال)</option>)}
      </select>
    </label>
    <Suspense fallback={<p role="status">در حال دریافت فرم…</p>}>
      <Form key={selected.code} busy={busy} setBusy={setBusy} />
    </Suspense>
  </div>;
}
