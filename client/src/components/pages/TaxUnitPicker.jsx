import { useState } from 'react';
import { Combobox } from '@base-ui/react/combobox';
import { ChevronDown, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { matchesUnit, units, unitLabel } from '@/lib/taxUnits';

export default function TaxUnitPicker({ code = '', disabled, charge }) {
  const [value, setValue] = useState(() => units.find(u => u.code === code) ?? null);
  const [manual, setManual] = useState(!!code && !value);
  const [custom, setCustom] = useState(code);
  return <div>
    <div className="flex items-center justify-between gap-1">
      <span>واحد {charge ? '(الزامی برای شارژ فعال)' : '(اختیاری)'}</span>
      <button type="button" className="text-xs text-primary underline" disabled={disabled}
        onClick={() => {
          if (manual) setValue(units.find(u => u.code === custom) ?? null);
          else setCustom(value?.code ?? '');
          setManual(!manual);
        }}>{manual ? 'انتخاب از فهرست' : 'ورود دستی'}</button>
    </div>
    {manual ? <Input aria-label="کد واحد" disabled={disabled} dir="ltr" name="mu" inputMode="numeric"
      maxLength={8} value={custom} onChange={e => setCustom(e.target.value)} /> :
      <Combobox.Root items={units} value={value} onValueChange={setValue} disabled={disabled}
        itemToStringLabel={unitLabel} filter={matchesUnit}>
        <input type="hidden" name="mu" value={value?.code ?? ''} />
        <div className="flex h-9 items-center rounded-md border border-input px-2 focus-within:ring-2 focus-within:ring-ring">
          <Combobox.Input aria-label="واحد اندازه‌گیری" placeholder="جست‌وجوی نام یا کد" className="min-w-0 flex-1 bg-transparent outline-none" />
          <Combobox.Clear aria-label="پاک کردن واحد"><X size={16} /></Combobox.Clear>
          <Combobox.Trigger aria-label="فهرست واحدها"><ChevronDown size={16} /></Combobox.Trigger>
        </div>
        <Combobox.Portal>
          <Combobox.Positioner sideOffset={4} className="z-50">
            <Combobox.Popup dir="rtl" className="w-[var(--anchor-width)] rounded-lg border bg-popover text-sm text-popover-foreground shadow-lg">
              <Combobox.Empty className="p-3 empty:hidden">واحدی پیدا نشد</Combobox.Empty>
              <Combobox.List className="max-h-[min(16rem,var(--available-height))] overflow-y-auto p-1">
                {unit => <Combobox.Item key={unit.code} value={unit}
                  className="flex cursor-pointer justify-between gap-2 rounded-md px-3 py-2 data-highlighted:bg-accent data-selected:font-bold">
                  {unit.name}<bdi className="text-muted-foreground">{unit.code}</bdi>
                </Combobox.Item>}
              </Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>}
  </div>;
}
