import { useState } from 'react';
import { Button } from '@/components/ui/button';
import AreaField from './AreaField';

const options = [
  ['naturalOrLegal', 'نوع مالک', [['natural', 'حقیقی'], ['legal', 'حقوقی']]],
  ['isActive', 'وضعیت فعالیت مالک', [['true', 'فعال'], ['false', 'غیرفعال']]],
  ['contractCount', 'تعداد قراردادهای مالک', [['single', 'تک‌قراردادی'], ['multiple', 'چندقراردادی']]],
];

export default function ContractFilters({ filters, apply }) {
  const [draft, setDraft] = useState(filters);
  const { minArea, maxArea } = draft;
  const reversed = minArea && maxArea && Number(minArea) > Number(maxArea);

  function change(key, value) {
    setDraft(prev => ({ ...prev, [key]: value }));
  }

  return (
    <form id="contract-filters" className="space-y-4 rounded-xl border bg-card p-4"
      onSubmit={event => {
        event.preventDefault();
        if (!reversed) apply(Object.fromEntries(Object.entries(draft).filter(([, value]) => value)));
      }}>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {options.map(([key, title, items]) => (
          <label key={key} className="flex flex-col gap-2 text-sm font-medium">
            {title}
            <select className="h-8 rounded-lg border bg-background px-2 font-normal"
              value={draft[key] ?? ''} onChange={event => change(key, event.target.value)}>
              <option value="">همه</option>
              {items.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
            </select>
          </label>
        ))}
        <AreaField id="minArea" label="مساحت از" required={false} value={minArea ?? ''}
          onChange={value => change('minArea', value)} />
        <AreaField id="maxArea" label="مساحت تا" required={false} value={maxArea ?? ''}
          onChange={value => change('maxArea', value)} />
      </div>
      {reversed && <p role="alert" className="text-sm text-destructive">حداقل مساحت نباید از حداکثر بیشتر باشد.</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={!!reversed}>اعمال فیلترها</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => apply({})}>پاک کردن فیلترها</Button>
      </div>
    </form>
  );
}
