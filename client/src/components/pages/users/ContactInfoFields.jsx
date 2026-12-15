import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const fields = [
  ['name', 'نام و نام خانوادگی', 'text'],
  ['position', 'سمت', 'text'],
  ['phoneNumber', 'شماره موبایل (اختیاری)', 'tel'],
];

export default function ContactInfoFields({ value, onChange }) {
  const rows = value.length ? value : [{}];

  function update(index, key, text) {
    onChange(rows.map((row, i) => i === index ? { ...row, [key]: text } : row));
  }

  return (
    <fieldset className="space-y-4 rounded-xl border p-4">
      <legend className="px-2 text-sm font-semibold">اطلاعات افراد رابط</legend>
      {rows.map((row, index) => (
        <div key={index} className="space-y-3 border-b pb-4">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-medium">رابط {(index + 1).toLocaleString('fa-IR')}</h4>
            {rows.length > 1 && (
              <Button
                type="button" size="xs" variant="ghost" className="text-destructive"
                aria-label={'حذف رابط ' + (index + 1)}
                onClick={() => onChange(rows.filter((_, i) => i !== index))}
              >
                <Trash2 /> حذف
              </Button>
            )}
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            {fields.map(([key, label, type]) => {
              const id = 'contact-' + index + '-' + key;
              return (
                <div key={key} className="space-y-2">
                  <Label htmlFor={id}>{label}</Label>
                  <Input
                    id={id}
                    type={type}
                    dir={type === 'tel' ? 'ltr' : 'rtl'}
                    value={row[key] ?? ''}
                    onChange={event => update(index, key, event.target.value)}
                  />
                </div>
              );
            })}
          </div>
        </div>
      ))}
      <Button type="button" size="xs" variant="outline" onClick={() => onChange([...rows, {}])}>
        <Plus /> افزودن رابط
      </Button>
    </fieldset>
  );
}
