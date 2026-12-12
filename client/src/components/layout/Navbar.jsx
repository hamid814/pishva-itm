import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Menu, LogOut, Sun, Moon } from 'lucide-react';
import { useStore } from '@/store/store';
import { useLocation } from 'wouter';

export default function Navbar({ onMenuClick }) {
  const user = useStore((state) => state.user);
  const logout = useStore((state) => state.logout);
  const theme = useStore((state) => state.theme);
  const toggleTheme = useStore((state) => state.toggleTheme);

  const [, navigate] = useLocation();

  const handleLogout = async () => {
    try {
      await logout();
      navigate('/login');
    } catch (error) {
      console.error('Logout error:', error);
    }
  };

  return (
    <header className="h-16 shrink-0 border-b bg-background flex items-center justify-between px-4">
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          className="hidden md:inline-flex"
          onClick={onMenuClick}
        >
          <Menu size={20} />
        </Button>

        <h1 className="font-semibold text-sm sm:text-base">
          سیستم مدیریت شهرک صنعتی پیشوا
        </h1>
      </div>

      <div className="flex items-center gap-3">
        <span className="hidden sm:block text-sm text-muted-foreground">
          {user?.name || 'کاربر'}
        </span>
        <Button
          variant="ghost"
          size="icon"
          onClick={toggleTheme}
          title={theme === 'dark' ? 'تم روشن' : 'تم تیره'}
          aria-label={
            theme === 'dark' ? 'فعال کردن تم روشن' : 'فعال کردن تم تیره'
          }
        >
          {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={handleLogout}
          className="gap-2"
        >
          <LogOut size={16} />
          <span className="hidden sm:inline">خروج</span>
        </Button>
      </div>
    </header>
  );
}
