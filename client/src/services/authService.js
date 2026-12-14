import api from '@/lib/api';

const authService = {
  changePassword: (credentials) =>
    api('/auth/change-password', { method: 'POST', body: credentials }),

  login: (credentials) =>
    api('/auth/login', {
      method: 'POST',
      body: credentials,
    }),

  logout: () =>
    api('/auth/logout', {
      method: 'POST',
    }),

  me: () =>
    api('/auth/me', {
      method: 'GET',
      cache: 'no-store',
    }),
};

export default authService;
