import { useEffect, useState } from 'react';

export function today() {
  return new Intl.DateTimeFormat('fa-IR-u-nu-latn', {
    timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date()).replaceAll('/', '-');
}

export const types = { normal: 'عادی', smart: 'هوشمند' };
export const statuses = {
  normal: 'سالم', damaged: 'خراب', unread: 'عدم خوانش', inaccessible: 'عدم دسترسی',
  missing: 'بدون کنتور', 'illegal-connection': 'لوله‌کشی غیرمجاز',
};
export const connections = { connected: 'وصل', disconnected: 'قطع' };
export const selectClass = 'h-9 w-full rounded-lg border bg-background px-2 text-sm';
export const fa = value => value == null ? '—' : value.toLocaleString('fa-IR', { useGrouping: false });
export const size = value => ({ 0.5: '½', 0.75: '¾', 1.5: '۱½', 1.25: '۱¼' }[value] ?? fa(value)) + ' اینچ';
export const numbers = row => row.contracts.map(c => fa(c.contractNumber)).join('، ');

export function useRequest(load, params) {
  const [result, setResult] = useState({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const update = value => {
      if (!controller.signal.aborted) setResult({ ...value, params, attempt });
    };
    load(params, controller.signal).then(data => update({ data })).catch(err => update({ error: err.message }));
    return () => controller.abort();
  }, [load, params, attempt]);
  const current = result.params === params && result.attempt === attempt;
  return { ...(current ? result : {}), reload: () => setAttempt(n => n + 1) };
}
