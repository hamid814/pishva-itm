import api from '@/lib/api';

const userService = {
  addContract: (id, body) => api(`/users/${id}/contracts`, { method: 'POST', body }),

  // دریافت لیست کاربران
  getUsers: (params = {}) => {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(
        ([, value]) => value !== '' && value !== null && value !== undefined,
      ),
    );

    const query = new URLSearchParams(cleanParams).toString();

    return api(`/users${query ? `?${query}` : ''}`, {
      method: 'GET',
      cache: 'no-store',
    });
  },

  // دریافت لیست پیمانکارها
  getContractors: (params = {}) => {
    const query = new URLSearchParams({
      ...params,
      role: 'contractor',
      isActive: 'true',
    }).toString();

    return api(`/users?${query}`, {
      method: 'GET',
      cache: 'no-store',
    });
  },

  // ساخت کاربر
  createUser: (userData) =>
    api('/users', {
      method: 'POST',
      body: userData,
    }),

  // ویرایش کاربر
  updateUser: (id, userData) =>
    api(`/users/${id}`, {
      method: 'PUT',
      body: userData,
    }),
};

export default userService;
