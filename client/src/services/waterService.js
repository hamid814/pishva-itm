import api, { API_BASE_URL } from '@/lib/api';

const base = '/water/subscriptions';
const get = (url, signal) => api(url, { signal, cache: 'no-store' });

export default {
  deleteSubscription: (id, updatedAt) => api(base + '/' + id, { method: 'DELETE', body: { updatedAt } }),
  billingOptions: (id, signal) => get(base + '/' + id + '/bills', signal),
  previewBill: (id, body) => api(base + '/' + id + '/bills/preview', { method: 'POST', body }),
  issueBill: (id, body) => api(base + '/' + id + '/bills', { method: 'POST', body }),
  tariffs: (_, signal) => get('/water/tariffs', signal),
  createTariff: body => api('/water/tariffs', { method: 'POST', body }),
  previewTariff: body => api('/water/tariffs/preview', { method: 'POST', body }),
  anomalies: (filters, signal) => get('/water/anomalies?' + new URLSearchParams(filters), signal),
  review: (id, body) => api('/water/anomalies/' + id + '/review', { method: 'POST', body }),
  readings: ({ id, page }, signal) => get(base + '/' + id + '/readings?page=' + page, signal),
  revise: (id, readingId, body) => api(base + '/' + id + '/readings/' + readingId, { method: 'PUT', body }),
  photoUrl: (id, readingId) => API_BASE_URL + base + '/' + id + '/readings/' + readingId + '/photo',
  createReading(id, { photo, ...reading }) {
    let body = reading;
    if (photo) {
      body = new FormData();
      body.append('reading', JSON.stringify(reading));
      body.append('photo', photo.file, 'meter.jpg');
      body.append('confirmed', String(photo.confirmed));
    }
    const signal = reading.syncKey ? AbortSignal.timeout?.(30000) : undefined;
    return api(base + '/' + id + '/readings', { method: 'POST', body, signal });
  },
  list: (filters, signal) => get(base + '?' + new URLSearchParams(filters), signal),
  streets: signal => get('/streets', signal),
  order: (street, signal) => get(base + '/reading-order/' + street, signal),
  saveOrder: (street, items) => api(base + '/reading-order/' + street, { method: 'PUT', body: { items } }),
  details: (id, signal) => get(base + '/' + id, signal),
  save: (id, body) => api(id ? base + '/' + id : base, { method: id ? 'PUT' : 'POST', body }),
  events: (id, events) => api(base + '/' + id + '/events', { method: 'POST', body: { events } }),
  connection: (id, body) => api(base + '/' + id + '/connection-history', { method: 'POST', body }),
};
