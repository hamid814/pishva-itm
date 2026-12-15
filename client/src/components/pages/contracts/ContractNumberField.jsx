import { useEffect, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import service from '@/services/contractService';

export default function ContractNumberField({ id, value, onChange, editing, duplicate }) {
  const input = useRef(null);
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const number = Number(value);
  const invalid = !Number.isSafeInteger(number) || number < 1;
  const check = !editing && value !== '' && !invalid && !duplicate;
  const status = check && result?.number === number ? result.status : null;

  useEffect(() => {
    if (!check) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const { available } = await service.availability(number, controller.signal);
        if (!controller.signal.aborted) {
          setResult({ number, status: available ? 'available' : 'taken' });
        }
      } catch {
        if (!controller.signal.aborted) setResult({ number, status: 'failed' });
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [number, check, attempt]);

  let message = '';
  if (!editing && value !== '') {
    if (invalid) message = 'شماره باید یک عدد صحیح مثبت در محدوده مجاز باشد.';
    else if (duplicate) message = 'این شماره در همین فرم تکرار شده است.';
    else if (status === 'taken') message = 'این شماره قرارداد قبلاً ثبت شده است.';
    else if (status === 'failed') message = 'بررسی شماره انجام نشد.';
    else if (!status) message = 'در حال بررسی شماره قرارداد…';
  }
  const pending = check && !status;
  useEffect(() => {
    input.current.setCustomValidity(message);
  }, [message]);

  function handleChange(event) {
    const digits = event.target.value.replace(/[۰-۹٠-٩]/g, digit => digit.charCodeAt(0) % 16);
    if (!/^[0-9]*$/.test(digits)) return;
    if (Number(digits) !== number) setResult(null);
    onChange(digits);
  }

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{editing ? 'شماره قرارداد (ثابت)' : 'شماره قرارداد *'}</Label>
      <Input ref={input} id={id} name="contractNumber" type="text" inputMode="numeric"
        value={value} onChange={handleChange} readOnly={editing} required
        aria-invalid={!!message && !pending} aria-describedby={message ? id + '-message' : undefined} />
      {message && (
        <p id={id + '-message'} role="status"
          className={pending ? 'text-xs text-muted-foreground' : 'text-xs text-destructive'}>
          {message}
          {status === 'failed' && (
            <button type="button" className="ms-2 underline"
              onClick={() => { setResult(null); setAttempt(n => n + 1); }}>
              تلاش دوباره
            </button>
          )}
        </p>
      )}
    </div>
  );
}
