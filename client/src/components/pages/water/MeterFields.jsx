import { Input } from '@/components/ui/input';
import { selectClass, types } from './water';
import { WaterDate } from './WaterDate';

export default function MeterFields({ streets, value, change }) {
  const smart = value.meterType === 'smart';
  const set = patch => change({ ...value, ...patch });
  const input = (key, props) => <Input name={key} value={value[key] ?? ''}
    onChange={e => set({ [key]: e.target.value })} {...props} />;
  return (
    <div className="grid gap-3 sm:grid-cols-2 [&_label]:space-y-1">
      <label>خیابان انشعاب *<select className={selectClass} name="street" required value={value.street || ''}
        onChange={e => set({ street: e.target.value })}>
        <option value="">انتخاب خیابان</option>
        {streets.map(s => <option key={s._id} value={s._id}>{s.name}</option>)}
      </select></label>
      <label>ترتیب بازدید *{input('readingOrder', { inputMode: 'numeric', required: true })}</label>
      <label>سایز انشعاب به اینچ *{input('branchSize', { inputMode: 'decimal', required: true, placeholder: 'مثلاً ۰٫۵' })}</label>
      <label>نوع کنتور<select className={selectClass} value={value.meterType || ''}
        onChange={e => set({ meterType: e.target.value || null, hasShutoffValve: null,
          ...(!e.target.value && { meterSerialNumber: null, meterInstallationDate: null }) })}>
        <option value="">بدون کنتور</option>
        {Object.entries(types).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select></label>
      {value.meterType && <>
        <label>شماره سریال {smart && '*'}{input('meterSerialNumber', { required: smart })}</label>
        <WaterDate title={'تاریخ نصب' + (smart ? ' *' : '')} value={value.meterInstallationDate || ''}
          change={date => set({ meterInstallationDate: date || null })} required={smart} />
      </>}
      {smart && <label>قطع‌کن *<select className={selectClass} name="valve" required value={value.hasShutoffValve ?? ''}
        onChange={e => set({ hasShutoffValve: e.target.value === '' ? null : e.target.value === 'true' })}>
        <option value="">انتخاب کنید</option><option value="true">دارد</option><option value="false">ندارد</option>
      </select></label>}
    </div>
  );
}
