const getInitialTheme = () => {
  if (typeof window === 'undefined') return 'light';

  return localStorage.getItem('theme') === 'dark' ? 'dark' : 'light';
};

const applyTheme = (theme) => {
  if (typeof document === 'undefined') return;

  document.documentElement.classList.toggle('dark', theme === 'dark');
};

const initialTheme = getInitialTheme();

// اعمال تم قبل از نمایش کامپوننت‌ها
applyTheme(initialTheme);

export const themeSlice = (set, get) => ({
  theme: initialTheme,

  setTheme: (theme) => {
    localStorage.setItem('theme', theme);
    applyTheme(theme);
    set({ theme });
  },

  toggleTheme: () => {
    const nextTheme = get().theme === 'dark' ? 'light' : 'dark';

    localStorage.setItem('theme', nextTheme);
    applyTheme(nextTheme);
    set({ theme: nextTheme });
  },
});
