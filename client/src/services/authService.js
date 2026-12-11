import api from '@/lib/api';

const authService = {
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
    }),
};

export default authService;
