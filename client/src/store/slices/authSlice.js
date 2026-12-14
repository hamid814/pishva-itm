import authService from '@/services/authService';

const authSlice = (set) => ({
  // State
  user: null,
  isAuthenticated: false,
  isAuthChecked: false,
  isLoading: false,
  error: null,

  // Login
  login: async (credentials) => {
    set({ isLoading: true, error: null });

    try {
      const response = await authService.login(credentials);

      set({
        user: response.user,
        isAuthenticated: true,
        isAuthChecked: true,
        isLoading: false,
        error: null,
      });

      return response;
    } catch (error) {
      set({
        isLoading: false,
        error: error.message,
      });

      throw error;
    }
  },

  changePassword: async (credentials) => {
    const { user } = await authService.changePassword(credentials);
    set({ user, error: null });
  },

  // Logout
  logout: async () => {
    set({ isLoading: true, error: null });

    try {
      await authService.logout();

      set({
        user: null,
        isAuthenticated: false,
        isAuthChecked: true,
        isLoading: false,
        error: null,
      });
    } catch (error) {
      set({
        isLoading: false,
        error: error.message,
      });

      throw error;
    }
  },

  checkAuth: async () => {
    set({ isLoading: true, error: null });

    try {
      const response = await authService.me();

      set({
        user: response.user,
        isAuthenticated: true,
        isAuthChecked: true,
        isLoading: false,
        error: null,
      });

      return response;
    } catch (error) {
      if (error.status === 401) {
        set({
          user: null,
          isAuthenticated: false,
          isAuthChecked: true,
          isLoading: false,
          error: null,
        });

        return null;
      }

      set({
        isAuthChecked: true,
        isLoading: false,
        error: error.message,
      });

      throw error;
    }
  },

  // Clear authentication
  clearAuth: () =>
    set({
      user: null,
      isAuthenticated: false,
      isAuthChecked: true,
      isLoading: false,
      error: null,
    }),

  clearError: () => set({ error: null }),
});

export default authSlice;
