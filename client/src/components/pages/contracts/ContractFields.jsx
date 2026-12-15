import { useId } from 'react';
import * as picker from 'react-multi-date-picker';
import persian from 'react-date-object/calendars/persian';
import persianFa from 'react-date-object/locales/persian_fa';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const DatePicker = picker.default.default ?? picker.default;

export default function ContractFields({ value, onChange, editing = false }) {
  const prefix = useId();
  const set = (key, next) => onChange(prev => ({ ...prev, [key]: next }));
  const field = (key, label, props = {}) => (
    <div className="space-y-2">
      <Label htmlFor={prefix + key}>{label}</Label>
      <Input id={prefix + key} name={key} value={value[key] ?? ''}
        onChange={event => set(key, event.target.value)} {...props} />
    </div>
  );
  return (
    <fieldset className="grid gap-4 sm:grid-cols-2">
      {field('contractNumber', editing ? 'شماره قرارداد (ثابت)' : 'شماره قرارداد *', {
        type: 'number', min: 1, max: Number.MAX_SAFE_INTEGER, step: 1, required: true, readOnly: editing,
      })}
      {field('area', 'مساحت (متر مربع) *', { type: 'number', min: 0.01, step: 'any', required: true })}
      {field('businessType', 'نوع فعالیت')}
      {field('plateNumber', 'شماره پلاک')}
      {field('address', 'آدرس واحد صنعتی')}
      <div className="space-y-2">
        <Label htmlFor={prefix + 'contractStartDate'}>تاریخ شروع قرارداد</Label>
        <DatePicker id={prefix + 'contractStartDate'} calendar={persian} locale={persianFa}
          format="YYYY-MM-DD" value={value.contractStartDate || ''}
          containerClassName="w-full" inputClass="h-9 w-full rounded-lg border bg-background px-3 text-sm"
          placeholder="انتخاب تاریخ شمسی"
          onChange={date => set('contractStartDate', date
            ? date.format('YYYY-MM-DD').replace(/[۰-۹]/g, digit => '۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))
            : '')} />
      </div>
    </fieldset>
  );
}
