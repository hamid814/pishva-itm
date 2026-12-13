import userService from '@/services/userService';

const userSlice = (set) => ({
  // State
  users: [],
  pagination: null,
  usersLoading: false,
  usersError: null,
  createUserLoading: false,
  createUserError: null,
  updateUserLoading: false,
  updateUserError: null,

  // دریافت کاربران
  fetchUsers: async (params = {}) => {
    set({ usersLoading: true, usersError: null });

    try {
      const response = await userService.getUsers(params);

      set({
        users: response.users,
        pagination: response.pagination,
        usersLoading: false,
        usersError: null,
      });

      return response;
    } catch (error) {
      set({
        usersLoading: false,
        usersError: error.message,
      });

      throw error;
    }
  },

  // دریافت پیمانکارها
  fetchContractors: async (params = {}) => {
    set({ usersLoading: true, usersError: null });

    try {
      const response = await userService.getContractors(params);

      set({
        users: response.users,
        usersLoading: false,
        usersError: null,
      });

      return response;
    } catch (error) {
      set({
        usersLoading: false,
        usersError: error.message,
      });

      throw error;
    }
  },

  createUser: async (userData) => {
    set({
      createUserLoading: true,
      createUserError: null,
    });

    try {
      const response = await userService.createUser(userData);

      set((state) => ({
        createUserLoading: false,
        createUserError: null,
        users: response.user ? [response.user, ...state.users] : state.users,
        pagination: state.pagination
          ? {
              ...state.pagination,
              total: state.pagination.total + 1,
            }
          : state.pagination,
      }));

      return response;
    } catch (error) {
      set({
        createUserLoading: false,
        createUserError: error.message,
      });

      throw error;
    }
  },

  updateUser: async (id, userData) => {
    set({
      updateUserLoading: true,
      updateUserError: null,
    });

    try {
      const response = await userService.updateUser(id, userData);

      set((state) => ({
        updateUserLoading: false,
        updateUserError: null,
        users: state.users.map((user) =>
          user._id === id ? response.user : user,
        ),
      }));

      return response;
    } catch (error) {
      set({
        updateUserLoading: false,
        updateUserError: error.message,
      });

      throw error;
    }
  },

  // پاک کردن لیست کاربران
  clearUsers: () =>
    set({
      users: [],
      pagination: null,
      usersError: null,
    }),
});

export default userSlice;
