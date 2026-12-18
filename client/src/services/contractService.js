import api from '@/lib/api';

export default {
  remove: row => api('/contracts/' + row.contractNumber, {
    method: 'DELETE', body: { id: row._id, updatedAt: row.updatedAt },
  }),
  availability: (number, signal) =>
    api('/contracts/' + number + '/availability', { signal, cache: 'no-store' }),
  list: (filters, signal) =>
    api('/contracts?' + new URLSearchParams(filters), { signal, cache: 'no-store' }),
  create: (ownerId, body) => api(`/users/${ownerId}/contracts`, { method: 'POST', body }),
  update: (number, body) => api(`/contracts/${number}`, { method: 'PUT', body }),
};
