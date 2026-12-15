import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

function formatArea(text) {
  const [whole, fraction] = text.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return fraction === undefined ? grouped : grouped + '.' + fraction;
}

export default function AreaField({ id, value, onChange, label = 'مساحت', required = true }) {
  const [focused, setFocused] = useState(false);
  const text = String(value);
  const invalid = text !== '' && (!Number.isFinite(Number(text)) || Number(text) < 0.01);

  function handleChange(event) {
    let next = event.target.value.trim()
      .replace(/[۰-۹٠-٩]/g, digit => digit.charCodeAt(0) % 16)
      .replace('٫', '.').replaceAll('٬', ',');
    if (next.includes(',')) {
      if (!/^\d{1,3}(,\d{3})+(\.\d{0,2})?$/.test(next)) return;
      next = next.replaceAll(',', '');
    }
    if (!/^\d*(\.\d{0,2})?$/.test(next)) return;
    onChange(next.startsWith('.') ? '0' + next : next);
  }

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}{required && ' *'}</Label>
      <div className="relative">
        <Input
          id={id} name={required ? 'area' : id} type="text" inputMode="decimal" dir="ltr" required={required}
          className="pr-20" value={focused ? text : formatArea(text)}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            if (text.endsWith('.')) onChange(text.slice(0, -1));
          }}
          onChange={handleChange}
          ref={node => {
            node?.setCustomValidity(invalid ? 'مساحت باید حداقل ۰٫۰۱ متر مربع باشد.' : '');
          }}
          aria-invalid={invalid} aria-describedby={id + '-unit'}
        />
        <span id={id + '-unit'} className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-muted-foreground">
          متر مربع
        </span>
      </div>
      {(required || invalid) && <p className={invalid ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>
        حداقل ۰٫۰۱ متر مربع، حداکثر دو رقم اعشار
      </p>}
    </div>
  );
}
