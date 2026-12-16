import service from '@/services/waterService';

function transaction(actor, write, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('water-route-' + actor, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('visits');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('visits', write ? 'readwrite' : 'readonly');
      const store = tx.objectStore('visits');
      tx.onabort = () => reject(tx.error || new Error('مسیر تغییر کرده است. دوباره باز کنید.'));
      const result = run(store, tx);
      tx.oncomplete = () => resolve(result?.result);
      db.close();
    };
  });
}

export const loadRoute = actor => transaction(actor, false, store => store.getAll());

export async function download(actor, filters) {
  const rows = [];
  let page = 1;
  let total;
  do {
    const data = await service.list({ ...filters, page });
    total = data.pagination.total;
    for (const row of data.subscriptions) {
      const { _id, owner, street, contracts, meterSerialNumber, latestReading, latestReadingAt,
        averageDailyConsumption, averageDailyConsumption6M, averageDailyConsumption12M } = row;
      rows.push({ _id, owner: { name: owner?.name }, street: { name: street?.name },
        contracts: contracts.map(({ contractNumber, plateNumber }) => ({ contractNumber, plateNumber })),
        meterSerialNumber, latestReading, latestReadingAt, averageDailyConsumption,
        averageDailyConsumption6M, averageDailyConsumption12M });
    }
    if (page >= data.pagination.totalPages) break;
    page++;
  } while (rows.length < total);
  if (!total || rows.length !== total || new Set(rows.map(r => r._id)).size !== total) {
    throw new Error('مسیر خالی است یا ترتیب آن تغییر کرده است.');
  }
  await replace(actor, { rows, version: Date.now() });
}

export function replace(actor, route) {
  return transaction(actor, true, (store, tx) => {
    const all = store.getAll();
    all.onsuccess = () => {
      if (all.result.some(item => item.body)) return tx.abort();
      store.clear();
      if (route) store.put(route, 'route');
    };
  });
}

export function enqueue(actor, version, id, body) {
  const random = crypto.getRandomValues(new Uint8Array(16));
  const syncKey = actor + ':' + Array.from(random, n => n.toString(16).padStart(2, '0')).join('');
  return transaction(actor, true, (store, tx) => {
    const current = store.get('route');
    current.onsuccess = () => {
      if (current.result?.version !== version) return tx.abort();
      store.add({ id, syncKey, body: { ...body, syncKey } }, id);
    };
  });
}

export function updateVisit(actor, item, next) {
  return transaction(actor, true, (store, tx) => {
    const current = store.get(item.id);
    current.onsuccess = () => {
      if (current.result?.body?.syncKey !== item.syncKey) return tx.abort();
      if (next) store.put(next, item.id);
      else store.delete(item.id);
    };
  });
}

export async function syncRoute(actor) {
  for (const item of await loadRoute(actor)) {
    if (!item.body) continue;
    let next;
    try {
      const response = await service.createReading(item.id, item.body);
      if (!response?.reading?._id) throw new Error('پاسخ سرور معتبر نیست.');
      next = { id: item.id, warning: response.warning };
    } catch (err) {
      if (!err.status || err.status >= 500) throw new Error('ارسال متوقف شد. دوباره تلاش کنید.', { cause: err });
      next = { ...item, error: err.message };
    }
    await updateVisit(actor, item, next);
  }
}
