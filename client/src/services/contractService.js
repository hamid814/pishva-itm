import api from '@/lib/api';

export default {
  list: (filters, signal) =>
    api('/contracts?' + new URLSearchParams(filters), { signal, cache: 'no-store' }),
  create: (ownerId, body) => api(`/users/${ownerId}/contracts`, { method: 'POST', body }),
  update: (number, body) => api(`/contracts/${number}`, { method: 'PUT', body }),
};
