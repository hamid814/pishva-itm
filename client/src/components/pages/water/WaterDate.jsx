import * as picker from 'react-multi-date-picker';
import persian from 'react-date-object/calendars/persian';
import fa from 'react-date-object/locales/persian_fa';

const DatePicker = picker.default.default ?? picker.default;

export function WaterDate({ title, value, change, required = false }) {
  return (
    <label className="block space-y-1"><span className="block">{title}</span>
      <DatePicker calendar={persian} locale={fa} format="YYYY-MM-DD" value={value} required={required}
        containerClassName="w-full" inputClass="h-9 w-full rounded-lg border bg-background px-3 text-sm"
        placeholder="انتخاب تاریخ شمسی" onChange={d => change(d?.format('YYYY-MM-DD') || '')} />
    </label>
  );
}
