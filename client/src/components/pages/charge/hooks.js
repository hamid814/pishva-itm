import { useState } from 'react';
import api from '@/lib/api';
import { useRequest } from '../water/water';

const load = (url, signal) => api(url, { signal, cache: 'no-store' });
export function useData(url) {
  return useRequest(load, url);
}

export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(action) {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await action(); }
    catch (e) { setError(e.data?.results?.find(r => r.error)?.error || e.message); }
    finally { setBusy(false); }
  }
  return { busy, run, error };
}
